import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUCKET = "nova-script-source";
const MAX_SOURCE_BYTES = 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const BUILD_BUCKET = "nova-protected-builds";

const RBXCRYPT_API_URL = "https://rbxcrypt.cc/api/obfuscate";
const RBXCRYPT_API_KEY_FALLBACK = "13jdw071vxrimtou9m41mbz6sl";

function rbxcryptKey() {
  try {
    return Deno.env.get("RBXCRYPT_API_KEY") || RBXCRYPT_API_KEY_FALLBACK;
  } catch {
    return RBXCRYPT_API_KEY_FALLBACK;
  }
}

// Per-plan manual obfuscation quotas for the Obfuscate tab.
// Auto-obfuscation for scripts/loaders does NOT consume quota.
const OBFUSCATION_LIMITS: Record<string, number> = {
  FREE: 5,
  BASIC: 25,
  PREMIUM: 100,
  PRO: 500,
  ENTERPRISE: -1,
};

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "Cache-Control": "no-store" } }); }
function fail(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "Request failed";
  const code = message.includes("OBFUSCATION_QUOTA_EXCEEDED") ? 429 : status;
  return json({ error: message }, code);
}
function base64(bytes: Uint8Array) { let value = ""; for (const byte of bytes) value += String.fromCharCode(byte); return btoa(value); }
function unbase64(value: string) { const raw = atob(value); return Uint8Array.from(raw, (char) => char.charCodeAt(0)); }

function extractObfuscated(payload: any): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = [
    payload.obfuscated,
    payload.obfuscatedCode,
    payload.obfuscated_code,
    payload.code,
    payload.result,
    payload.data,
    payload.output,
    payload.script,
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value;
  }
  if (payload.data && typeof payload.data === "object") return extractObfuscated(payload.data);
  return null;
}

async function rbxcryptObfuscate(code: string): Promise<{ source: string; raw: unknown }> {
  if (typeof code !== "string" || !code.trim()) throw new Error("SOURCE_REQUIRED");
  if (encoder.encode(code).byteLength > MAX_SOURCE_BYTES) throw new Error("SOURCE_TOO_LARGE");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(RBXCRYPT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, apiKey: rbxcryptKey() }),
      signal: controller.signal,
    });
    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      const text = await response.text().catch(() => "");
      if (!response.ok) throw new Error(`RBXCRYPT_FAILED: HTTP ${response.status}`);
      if (text && text.trim()) return { source: text, raw: { raw: true } };
      throw new Error("RBXCRYPT_BAD_RESPONSE");
    }
    if (!response.ok) throw new Error(`RBXCRYPT_FAILED: ${payload?.error || payload?.message || `HTTP ${response.status}`}`);
    if (payload?.error) throw new Error(`RBXCRYPT_FAILED: ${payload.error}`);
    const obfuscated = extractObfuscated(payload);
    if (!obfuscated) throw new Error("RBXCRYPT_BAD_RESPONSE: no obfuscated code in response");
    return { source: obfuscated, raw: payload };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error("RBXCRYPT_FAILED: request timed out");
    throw error instanceof Error ? error : new Error("RBXCRYPT_FAILED");
  } finally {
    clearTimeout(timeout);
  }
}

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

function assertSourceText(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("SOURCE_REQUIRED");
  if (/getgenv\s*\(\s*\)\s*\.\s*KEY_TIER\s*=\s*[^=]/i.test(value) && /KEY_TIER\s*=\s*["']premium["']/i.test(value)) {
    throw new Error("TIER_SPOOF_PATTERN_REJECTED: remove hardcoded KEY_TIER assignments; gate premium with server-scoped script keys instead");
  }
  const bytes = encoder.encode(value);
  if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("SOURCE_TOO_LARGE");
  return value;
}

async function getRpcRow(client: any, name: string, params: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data[0] : data;
}

// Auto-obfuscate via rbxcrypt, then encrypt + store. Used for create/save/restore.
// Quota is NOT consumed here — auto-protection is always on and unlimited.
async function storeAutoProtectedVersion(ctx: any, scriptId: string, rawSource: string, restoredFrom: string | null = null) {
  const clean = assertSourceText(rawSource);
  let obfuscated: string;
  try {
    obfuscated = (await rbxcryptObfuscate(clean)).source;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "RBXCRYPT_FAILED");
  }
  const bytes = encoder.encode(obfuscated);
  if (bytes.byteLength > MAX_SOURCE_BYTES * 4) throw new Error("PROTECTED_BUILD_TOO_LARGE");
  const encrypted = await encryptSource(bytes);
  const storagePath = `${scriptId}/${crypto.randomUUID()}.bin`;
  const { error: uploadError } = await ctx.supabaseAdmin.storage.from(BUCKET).upload(storagePath, new Blob([encrypted.payload], { type: "application/octet-stream" }), { contentType: "application/octet-stream", upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  try {
    const version = await getRpcRow(ctx.supabase, "nova_create_script_version", { p_script_id: scriptId, p_storage_path: storagePath, p_encrypted_storage_key: encrypted.encryptedStorageKey, p_source_hash_hex: encrypted.sourceHash, p_source_size: bytes.byteLength, p_restored_from: restoredFrom });
    // Immediately build + publish an rbxcrypt protected build so loaders serve
    // obfuscated code without any manual step.
    try {
      await createProtectedBuild(ctx, scriptId, version.id, true);
    } catch {
      // Version is still saved even if the build step fails; Protect latest can retry.
    }
    return version;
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
  const hasAssignmentBackdoor = /getgenv\s*\(\s*\)\s*\.\s*KEY_TIER\s*=\s*[^=]/i.test(sourceText) && /KEY_TIER\s*=\s*["']premium["']/i.test(sourceText);
  const hasTierRead = /getgenv\s*\(\s*\)\s*\.\s*KEY_TIER/i.test(sourceText) || /KEY_TIER\s*==\s*["']premium["']/i.test(sourceText);
  return { hasAssignmentBackdoor, hasTierRead };
}

async function getActorId(ctx: any): Promise<string> {
  const actorResult = await ctx.supabase.auth.getUser();
  const actorId = actorResult.data?.user?.id;
  if (!actorId) throw new Error("AUTH_REQUIRED");
  return actorId;
}

async function getPlanAndUsage(ctx: any, userId: string) {
  let plan = "FREE";
  try {
    const { data } = await ctx.supabaseAdmin.from("nova_profiles").select("plan").eq("id", userId).single();
    if (data?.plan) plan = String(data.plan);
  } catch {}
  const limit = OBFUSCATION_LIMITS[plan] ?? OBFUSCATION_LIMITS.FREE;
  let used = 0;
  try {
    const { count } = await ctx.supabaseAdmin.from("nova_obfuscation_usage").select("id", { count: "exact", head: true }).eq("user_id", userId);
    used = count ?? 0;
  } catch {}
  const remaining = limit === -1 ? -1 : Math.max(0, limit - used);
  return { plan, limit, used, remaining };
}

async function createProtectedBuild(ctx: any, scriptId: string, versionId: string, publish = false) {
  const startedAt = performance.now();
  const { source } = await loadVersionSource(ctx, scriptId, versionId);
  const storedText = decoder.decode(source);
  const tier = detectTierGating(storedText);
  if (tier.hasAssignmentBackdoor) throw new Error("TIER_SPOOF_PATTERN_REJECTED: remove hardcoded KEY_TIER assignments; gate premium with server-scoped script keys instead");
  // Stored versions are already rbxcrypt-obfuscated (see storeAutoProtectedVersion),
  // but old versions may predate the switch — always run through rbxcrypt so
  // every build + loader is protected.
  let finalSource: string;
  try {
    finalSource = (await rbxcryptObfuscate(storedText)).source;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "RBXCRYPT_FAILED");
  }
  const artifact = encoder.encode(finalSource);
  if (artifact.byteLength > 4 * 1024 * 1024) throw new Error("PROTECTED_BUILD_TOO_LARGE");
  const actorId = await getActorId(ctx);
  const artifactHash = await sha256Hex(artifact);
  const manifest = {
    pipeline: "rbxcrypt",
    provider: "rbxcrypt.cc",
    formatVersion: 2,
    scriptId,
    sourceVersionId: versionId,
    artifactHash,
    artifactSize: artifact.byteLength,
    createdAt: new Date().toISOString(),
    elapsedMs: Math.round(performance.now() - startedAt),
    clientTierGating: tier.hasTierRead ? "client-global-insecure-use-scoped-keys" : "server-scoped",
  };
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  const manifestHash = await sha256Hex(manifestBytes);
  const manifestSignature = await hmacHex(new Uint8Array(manifestHash.match(/.{2}/g)!.map((part: string) => parseInt(part, 16))));
  const storagePath = `${scriptId}/${crypto.randomUUID()}.lua`;
  const { error: uploadError } = await ctx.supabaseAdmin.storage.from(BUILD_BUCKET).upload(storagePath, new Blob([artifact], { type: "text/plain; charset=utf-8" }), { contentType: "text/plain; charset=utf-8", upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  try {
    const build = await getRpcRow(ctx.supabaseAdmin, "nova_service_record_protected_build", { p_actor_id: actorId, p_script_id: scriptId, p_source_version_id: versionId, p_artifact_storage_path: storagePath, p_artifact_hash_hex: artifactHash, p_artifact_size: artifact.byteLength, p_manifest: manifest, p_manifest_hash_hex: manifestHash, p_manifest_signature_hex: manifestSignature, p_format_version: 2 });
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
        try { return json({ script, version: await storeAutoProtectedVersion(ctx, script.id, String(body.source || "")) }, 201); }
        catch (error) { await ctx.supabase.rpc("nova_delete_script", { p_script_id: script.id }); throw error; }
      }
      if (action === "save-version") return json({ version: await storeAutoProtectedVersion(ctx, String(body.scriptId), String(body.source || "")) }, 201);
      if (action === "get-source") { const { version, source } = await loadVersionSource(ctx, String(body.scriptId), String(body.versionId)); return json({ versionId: version.id, source: decoder.decode(source) }); }
      if (action === "restore-version") { const { version, source } = await loadVersionSource(ctx, String(body.scriptId), String(body.versionId)); return json({ version: await storeAutoProtectedVersion(ctx, String(body.scriptId), decoder.decode(source), version.id) }, 201); }
      if (action === "protect-version") return json({ build: await createProtectedBuild(ctx, String(body.scriptId), String(body.versionId), body.publish === true) }, 201);
      if (action === "obfuscation-quota") {
        const actorId = await getActorId(ctx);
        return json(await getPlanAndUsage(ctx, actorId), 200);
      }
      // Manual Obfuscate tab: rbxcrypt + per-tier quota. Auto flows above are unlimited.
      if (action === "obfuscate") {
        if (typeof body.source !== "string" || !body.source.trim()) return json({ error: "SOURCE_REQUIRED" }, 400);
        const actorId = await getActorId(ctx);
        const usage = await getPlanAndUsage(ctx, actorId);
        if (usage.limit !== -1 && usage.used >= usage.limit) {
          return json({ error: "OBFUSCATION_QUOTA_EXCEEDED", usage }, 429);
        }
        const { source, raw } = await rbxcryptObfuscate(body.source);
        try {
          await ctx.supabaseAdmin.from("nova_obfuscation_usage").insert({ user_id: actorId, source_size: encoder.encode(body.source).byteLength });
        } catch {}
        const updated = await getPlanAndUsage(ctx, actorId);
        return json({ source, manifest: { pipeline: "rbxcrypt", provider: "rbxcrypt.cc", raw }, usage: updated }, 200);
      }
      return json({ error: "INVALID_ACTION" }, 400);
    } catch (error) { return fail(error); }
  }),
};
