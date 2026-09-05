import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUCKET = "nova-script-source";
const MAX_SOURCE_BYTES = 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const BUILD_BUCKET = "nova-protected-builds";

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "Cache-Control": "no-store" } }); }
function fail(error: unknown, status = 400) { return json({ error: error instanceof Error ? error.message : "Request failed" }, status); }
function base64(bytes: Uint8Array) { let value = ""; for (const byte of bytes) value += String.fromCharCode(byte); return btoa(value); }
function unbase64(value: string) { const raw = atob(value); return Uint8Array.from(raw, (char) => char.charCodeAt(0)); }

function masterKeyBytes() {
  const raw = Deno.env.get("NOVA_SOURCE_ENCRYPTION_KEY");
  if (!raw) throw new Error("SOURCE_STORAGE_NOT_CONFIGURED");
  const key = unbase64(raw);
  if (key.byteLength !== 32) throw new Error("SOURCE_STORAGE_NOT_CONFIGURED");
  return key;
}

async function aesKey(bytes: Uint8Array, usages: KeyUsage[]) { return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, usages); }
async function sha256Hex(source: Uint8Array) { const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", source)); return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(""); }
async function hmacHex(value: Uint8Array) {
  const secret = Deno.env.get("NOVA_BUILD_SIGNING_KEY");
  if (!secret) throw new Error("BUILD_SIGNING_NOT_CONFIGURED");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, value)), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function encryptSource(source: Uint8Array) {
  const dataKey = crypto.getRandomValues(new Uint8Array(32));
  const sourceIv = crypto.getRandomValues(new Uint8Array(12));
  const wrappingIv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: sourceIv }, await aesKey(dataKey, ["encrypt"]), source));
  const wrappedKey = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: wrappingIv }, await aesKey(masterKeyBytes(), ["encrypt"]), dataKey));
  const payload = new Uint8Array(sourceIv.byteLength + ciphertext.byteLength);
  payload.set(sourceIv); payload.set(ciphertext, sourceIv.byteLength);
  return { payload, encryptedStorageKey: JSON.stringify({ v: 1, wrappingIv: base64(wrappingIv), wrappedKey: base64(wrappedKey) }), sourceHash: await sha256Hex(source) };
}

async function decryptSource(payload: Uint8Array, encryptedStorageKey: string) {
  const metadata = JSON.parse(encryptedStorageKey);
  if (metadata?.v !== 1 || typeof metadata.wrappingIv !== "string" || typeof metadata.wrappedKey !== "string" || payload.byteLength <= 12) throw new Error("SOURCE_STORAGE_CORRUPT");
  const dataKey = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(metadata.wrappingIv) }, await aesKey(masterKeyBytes(), ["decrypt"]), unbase64(metadata.wrappedKey)));
  const source = await crypto.subtle.decrypt({ name: "AES-GCM", iv: payload.slice(0, 12) }, await aesKey(dataKey, ["decrypt"]), payload.slice(12));
  return new Uint8Array(source);
}

function sourceBytes(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new Error("SOURCE_REQUIRED");
  // Fail closed on planted tier spoofs at save time (also re-checked at build).
  if (/getgenv\s*\(\s*\)\s*\.\s*KEY_TIER\s*=\s*[^=]/i.test(value) && /KEY_TIER\s*=\s*["']premium["']/i.test(value)) {
    throw new Error("TIER_SPOOF_PATTERN_REJECTED: remove hardcoded KEY_TIER assignments; gate premium with server-scoped script keys instead");
  }
  const bytes = encoder.encode(value);
  if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("SOURCE_TOO_LARGE");
  return bytes;
}

async function getRpcRow(client: any, name: string, params: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data[0] : data;
}

async function storeVersion(ctx: any, scriptId: string, source: Uint8Array, restoredFrom: string | null = null) {
  const encrypted = await encryptSource(source);
  const storagePath = `${scriptId}/${crypto.randomUUID()}.bin`;
  const { error: uploadError } = await ctx.supabaseAdmin.storage.from(BUCKET).upload(storagePath, new Blob([encrypted.payload], { type: "application/octet-stream" }), { contentType: "application/octet-stream", upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  try {
    return await getRpcRow(ctx.supabase, "nova_create_script_version", { p_script_id: scriptId, p_storage_path: storagePath, p_encrypted_storage_key: encrypted.encryptedStorageKey, p_source_hash_hex: encrypted.sourceHash, p_source_size: source.byteLength, p_restored_from: restoredFrom });
  } catch (error) {
    await ctx.supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
    throw error;
  }
}

async function loadVersionSource(ctx: any, scriptId: string, versionId: string) {
  const version = await getRpcRow(ctx.supabase, "nova_get_script_version_source", { p_script_id: scriptId, p_version_id: versionId });
  if (!version) throw new Error("VERSION_NOT_FOUND");
  const { data, error } = await ctx.supabaseAdmin.storage.from(BUCKET).download(version.storage_path);
  if (error || !data) throw new Error(error?.message || "SOURCE_STORAGE_NOT_FOUND");
  return { version, source: await decryptSource(new Uint8Array(await data.arrayBuffer()), version.encrypted_storage_key) };
}

function detectTierGating(sourceText: string) {
  // A hardcoded `getgenv().KEY_TIER = "premium"` (single `=`) in stored source
  // is a planted bypass: anyone copying the script gets premium without a key.
  // Fail closed at build time. Reads (`== "premium"`) are allowed but flagged:
  // premium must ALSO be enforced by separate server-scoped scripts/keys, or a
  // runtime `getgenv().KEY_TIER="premium"` injection unlocks it for free.
  const hasAssignmentBackdoor = /getgenv\s*\(\s*\)\s*\.\s*KEY_TIER\s*=\s*[^=]/i.test(sourceText) && /KEY_TIER\s*=\s*["']premium["']/i.test(sourceText);
  const hasTierRead = /getgenv\s*\(\s*\)\s*\.\s*KEY_TIER/i.test(sourceText) || /KEY_TIER\s*==\s*["']premium["']/i.test(sourceText);
  return { hasAssignmentBackdoor, hasTierRead };
}

function protectionOptions(raw: unknown) {
  // Whitelisted, clamped obfuscation options for `protect-version` and the
  // stateless `obfuscate` action (Obfuscate tab server path). Everything
  // defaults on so existing callers are unaffected; `virtualize:false`
  // honors plans without VM and per-script opt-out.
  const input = (raw ?? {}) as Record<string, unknown>;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;
  const regions = Number(input.maxVmRegions ?? 10);
  const intensity = Number(input.intensity ?? 0.8);
  return {
    virtualize: bool(input.virtualize, true),
    maxVmRegions: Number.isFinite(regions) ? Math.max(0, Math.min(10, Math.floor(regions))) : 10,
    controlFlow: bool(input.controlFlow, true),
    envelope: bool(input.envelope, true),
    honeypots: bool(input.honeypots, true),
    intensity: Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.8,
  };
}

async function createProtectedBuild(ctx: any, scriptId: string, versionId: string, publish = false, options: Record<string, unknown> = {}) {
  const startedAt = performance.now();
  const { source } = await loadVersionSource(ctx, scriptId, versionId);
  const sourceText = decoder.decode(source);
  const tier = detectTierGating(sourceText);
  if (tier.hasAssignmentBackdoor) throw new Error("TIER_SPOOF_PATTERN_REJECTED: remove hardcoded KEY_TIER assignments; gate premium with server-scoped script keys instead");
  // Keep the parser/VM runtime off create-script and save-version cold starts.
  // Those actions only encrypt and store source; protection is loaded on demand.
  const { protectLuau } = await import("./protection/pipeline.mjs");
  const result = await protectLuau(sourceText, { maxPasses: 36, options });
  const artifact = encoder.encode(result.source);
  if (artifact.byteLength > 4 * 1024 * 1024) throw new Error("PROTECTED_BUILD_TOO_LARGE");
  const actorResult = await ctx.supabase.auth.getUser();
  const actorId = actorResult.data?.user?.id;
  if (!actorId) throw new Error("AUTH_REQUIRED");
  const artifactHash = await sha256Hex(artifact);
  const manifest = { ...result.manifest, scriptId, sourceVersionId: versionId, artifactHash, artifactSize: artifact.byteLength, createdAt: new Date().toISOString(), elapsedMs: Math.round(performance.now() - startedAt), clientTierGating: tier.hasTierRead ? "client-global-insecure-use-scoped-keys" : "server-scoped" };
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  const manifestHash = await sha256Hex(manifestBytes);
  const manifestSignature = await hmacHex(new Uint8Array(manifestHash.match(/.{2}/g)!.map((part: string) => parseInt(part, 16))));
  const storagePath = `${scriptId}/${crypto.randomUUID()}.lua`;
  const { error: uploadError } = await ctx.supabaseAdmin.storage.from(BUILD_BUCKET).upload(storagePath, new Blob([artifact], { type: "text/plain; charset=utf-8" }), { contentType: "text/plain; charset=utf-8", upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  try {
    const build = await getRpcRow(ctx.supabaseAdmin, "nova_service_record_protected_build", { p_actor_id: actorId, p_script_id: scriptId, p_source_version_id: versionId, p_artifact_storage_path: storagePath, p_artifact_hash_hex: artifactHash, p_artifact_size: artifact.byteLength, p_manifest: manifest, p_manifest_hash_hex: manifestHash, p_manifest_signature_hex: manifestSignature, p_format_version: result.manifest.formatVersion });
    if (publish) {
      const published = await getRpcRow(ctx.supabase, "nova_publish_build", { p_build_id: build.id });
      return { ...build, ...published, manifest };
    }
    return { ...build, manifest };
  } catch (error) { await ctx.supabaseAdmin.storage.from(BUILD_BUCKET).remove([storagePath]); throw error; }
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    try {
      const body = await req.json();
      const action = String(body?.action || "");
      if (action === "create-script") {
        const script = await getRpcRow(ctx.supabase, "nova_create_script", { p_project_id: body.projectId, p_name: body.name, p_description: body.description || "", p_protection_profile: "MAXIMUM", p_licensing_mode: body.licensingMode || "KEY_REQUIRED" });
        try { return json({ script, version: await storeVersion(ctx, script.id, sourceBytes(body.source)) }, 201); }
        catch (error) { await ctx.supabase.rpc("nova_delete_script", { p_script_id: script.id }); throw error; }
      }
      if (action === "save-version") return json({ version: await storeVersion(ctx, String(body.scriptId), sourceBytes(body.source)) }, 201);
      if (action === "get-source") { const { version, source } = await loadVersionSource(ctx, String(body.scriptId), String(body.versionId)); return json({ versionId: version.id, source: decoder.decode(source) }); }
      if (action === "restore-version") { const { version, source } = await loadVersionSource(ctx, String(body.scriptId), String(body.versionId)); return json({ version: await storeVersion(ctx, String(body.scriptId), source, version.id) }, 201); }
      if (action === "protect-version") return json({ build: await createProtectedBuild(ctx, String(body.scriptId), String(body.versionId), body.publish === true, protectionOptions(body.options)) }, 201);
      // Stateless obfuscation for the Obfuscate tab: runs the same hardened
      // pipeline without creating scripts, versions, or builds. Output is
      // never stored; size limits are enforced by the pipeline itself.
      if (action === "obfuscate") {
        if (typeof body.source !== "string" || !body.source.trim()) return json({ error: "SOURCE_REQUIRED" }, 400);
        const { protectLuau } = await import("./protection/pipeline.mjs");
        const result = await protectLuau(body.source, { maxPasses: 36, options: protectionOptions(body.options) });
        return json({ source: result.source, manifest: result.manifest }, 200);
      }
      return json({ error: "INVALID_ACTION" }, 400);
    } catch (error) { return fail(error); }
  }),
};
