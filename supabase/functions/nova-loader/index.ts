import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUILD_BUCKET = "nova-protected-builds";
const PUBLIC_LOADER_ORIGIN = "https://scripthub.online/novaauth/loader";
const encoder = new TextEncoder();
const RBXCRYPT_API_URL = "https://rbxcrypt.cc/api/obfuscate";
const RBXCRYPT_API_KEY_FALLBACK = "13jdw071vxrimtou9m41mbz6sl";
const loaderObfCache = new Map<string, string>();
function rbxcryptKey() {
  try {
    return Deno.env.get("RBXCRYPT_API_KEY") || RBXCRYPT_API_KEY_FALLBACK;
  } catch {
    return RBXCRYPT_API_KEY_FALLBACK;
  }
}
function extractRbxCrypt(payload: any): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = [payload.obfuscated, payload.obfuscatedCode, payload.obfuscated_code, payload.code, payload.result, payload.data, payload.output, payload.script];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value;
  }
  if (payload.data && typeof payload.data === "object") return extractRbxCrypt(payload.data);
  return null;
}
// Best-effort loader obfuscation: never break delivery. On any failure,
// timeout, or oversized input, the original loader is served unchanged.
async function tryRbxCryptLoader(code: string, timeoutMs = 8000): Promise<string> {
  try {
    if (typeof code !== "string" || !code.trim()) return code;
    if (encoder.encode(code).byteLength > 900 * 1024) return code;
    const cached = loaderObfCache.get(code);
    if (cached) return cached;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(RBXCRYPT_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, apiKey: rbxcryptKey() }),
        signal: controller.signal,
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload || payload.error) return code;
      const out = extractRbxCrypt(payload);
      if (!out) return code;
      if (loaderObfCache.size > 200) loaderObfCache.clear();
      loaderObfCache.set(code, out);
      return out;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return code;
  }
}

function response(body: string, status = 200, contentType = "text/plain; charset=utf-8") {
  // Fail-closed delivery headers: never cache a one-time bootstrap/payload,
  // never sniff it as HTML, never allow framing. Authorization itself is fully
  // server-side (challenge -> one-time session -> consume-once payload); there
  // are intentionally no client-side success flags that a crack could flip,
  // and no query-string key fallback (see below).
  return new Response(body, { status, headers: { "Content-Type": contentType, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" } });
}
function errorResponse(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
  return response(`print(${JSON.stringify(`[NovaAuth]: ${message}`)})\nerror(${JSON.stringify(message)})`, status);
}
function base64Url(bytes: Uint8Array) {
  let raw = ""; for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromHex(value: string) {
  if (!/^[0-9a-f]+$/i.test(value) || value.length % 2) throw new Error("INVALID_HEX");
  return Uint8Array.from(value.match(/.{2}/g) || [], part => parseInt(part, 16));
}
function randomSecret() { return base64Url(crypto.getRandomValues(new Uint8Array(32))); }
function requestDeviceId(req: Request) {
  const explicit = req.headers.get("x-device-id");
  if (explicit?.trim()) return explicit.trim();
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "";
  const userAgent = req.headers.get("user-agent") || "";
  const language = req.headers.get("accept-language") || "";
  return forwarded || userAgent || language ? `server:${forwarded}|${userAgent}|${language}` : null;
}
async function sha256Hex(value: string | Uint8Array) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}
async function verifyManifest(hashHex: string, signatureHex: string) {
  const secret = Deno.env.get("NOVA_BUILD_SIGNING_KEY");
  if (!secret) throw new Error("BUILD_SIGNING_NOT_CONFIGURED");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, fromHex(signatureHex), fromHex(hashHex));
}
const SESSION_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function randomLuaName() {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let name = "_";
  for (const byte of bytes) name += alphabet[byte % 52];
  return name;
}
function wrapSessionPayload(artifactText: string) {
  // Per-request envelope over the stored build. Fresh 128-bit key and fresh
  // locals every delivery make each payload textually unique, so a leaked
  // payload cannot be signature-matched and always traces to exactly one
  // consumed one-time session. Static readers must run the stub, and running
  // it is what the single-use session authorizes. Closed with assert so any
  // edit to the blob errors instead of running attacker bytes.
  const raw = encoder.encode(artifactText);
  const key = crypto.getRandomValues(new Uint8Array(16));
  const enc = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) enc[index] = (raw[index] + key[index % 16] + ((index * 31) & 0xff)) & 0xff;
  let bin = "";
  for (let index = 0; index < enc.length; index += 0x8000) {
    bin += String.fromCharCode.apply(null, Array.from(enc.subarray(index, index + 0x8000)));
  }
  const blob = btoa(bin);
  const B = randomLuaName();
  const K = randomLuaName();
  const T = randomLuaName();
  const M = randomLuaName();
  const O = randomLuaName();
  const L = randomLuaName();
  const N = randomLuaName();
  const P = randomLuaName();
  const I = randomLuaName();
  const A = randomLuaName();
  const C = randomLuaName();
  const D = randomLuaName();
  const E = randomLuaName();
  const V = randomLuaName();
  const S = randomLuaName();
  return `local ${B}='${blob}' ` +
    `local ${K}={${Array.from(key).join(",")}} ` +
    `local ${T}='${SESSION_B64}' ` +
    `local ${M}={} ` +
    `for ${I}=1,64 do ${M}[${T}:sub(${I},${I})]=${I}-1 end ` +
    `local ${O}={} ` +
    `local ${L}=${raw.length} ` +
    `local ${N}=0 ` +
    `local ${P}=1 ` +
    `while ${P}<=#${B} do ` +
    `local ${A}=${M}[${B}:sub(${P},${P})] or 0 ` +
    `local ${C}=${M}[${B}:sub(${P}+1,${P}+1)] or 0 ` +
    `local ${D}=${M}[${B}:sub(${P}+2,${P}+2)] or 0 ` +
    `local ${E}=${M}[${B}:sub(${P}+3,${P}+3)] or 0 ` +
    `local ${V}=${A}*262144+${C}*4096+${D}*64+${E} ` +
    `${N}=${N}+1 ${O}[${N}]=math.floor(${V}/65536) ` +
    `${N}=${N}+1 ${O}[${N}]=math.floor(${V}/256)%256 ` +
    `${N}=${N}+1 ${O}[${N}]=${V}%256 ` +
    `${P}=${P}+4 end ` +
    `local ${S}={} ` +
    `for ${I}=1,${L} do ${S}[${I}]=string.char((${O}[${I}]-${K}[(((${I}-1)%16)+1)]-(((${I}-1)*31)%256))%256) end ` +
    `return (assert(loadstring(table.concat(${S}))))()`;
}
function staticStub(slug: string) {
  // Static loader (per-script AND project universal): the copied command
  // carries no key and no string concatenation. The stub reads script_key
  // (plain global or getgenv) plus the game id at runtime via
  // tostring(game.GameId) and starts the normal challenge flow as its second
  // request. Served without validation or database access; every authorization
  // check still happens in the challenge/session exchange that follows.
  // Project slugs additionally auto-route server-side: exact game_id match
  // wins, otherwise the project's universal script loads. The stub itself is
  // obfuscated via rbxcrypt before delivery (see tryRbxCryptLoader).
  const base = `${PUBLIC_LOADER_ORIGIN}/${slug}.lua`;
  return `local _k=script_key\nif (_k==nil or _k=="") and getgenv then _k=getgenv().script_key end\nif type(_k)~="string" then _k="" end\nlocal _u=${JSON.stringify(base)} .. (_k ~= "" and "/" .. _k or "") .. "?game_id=" .. tostring(game.GameId)\nlocal _ok,_r=pcall(function() return game:HttpGet(_u) end)\nif not _ok then print("[NovaAuth]: Connection failed: "..tostring(_r)) error(_r) end\nlocal _f,_e=loadstring(_r)\nif not _f then print("[NovaAuth]: Authentication failed.") error(_e or "Nova Auth delivery failed") end\nreturn _f()`;
}
function luaBootstrap(url: string, authenticated = false) {
  const phase = authenticated
    ? `local _started=os.clock()\nprint(\"[NovaAuth]: [3/3] Successfully authenticated!\")`
    : `local _started=os.clock()\nprint(\"[NovaAuth]: [1/3] Preparing runtime...\")\nprint(\"[NovaAuth]: [2/3] Connecting to server...\")`;
  return `${phase}\nlocal _u=${JSON.stringify(url)}\nlocal _ok,_r=pcall(function() return game:HttpGet(_u) end)\nif not _ok then print(\"[NovaAuth]: Connection failed: \"..tostring(_r)) error(_r) end\nlocal _f,_e=loadstring(_r)\nif not _f then print(\"[NovaAuth]: Authentication failed: \"..tostring(_r)) error(_e or \"Nova Auth delivery failed\") end\n${authenticated ? `print(string.format(\"[NovaAuth]: Authenticated in %.3fs\",os.clock()-_started))` : ""}\nreturn _f()`;
}
function routeParts(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const index = parts.lastIndexOf("nova-loader");
  return index >= 0 ? parts.slice(index + 1) : parts;
}
async function rpcRow(client: any, name: string, params: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data[0] : data;
}
async function logDeliveryFailure(admin: any, req: Request, url: URL | null, parts: string[], message: string) {
  // Best-effort failure telemetry: a raised error rolls back any in-DB
  // insert, so FAILED attempts are recorded here instead of in the RPCs.
  // This must never throw and never alter the client response.
  try {
    if (message === "LOADER_NOT_FOUND" || message === "METHOD_NOT_ALLOWED" || message === "DELIVERY_FAILED") return;
    let slug: string | null = null;
    let sessionId: string | null = null;
    if (parts[0] === "session" || parts[0] === "payload") {
      if (parts[1] && /^[0-9a-f-]{36}$/i.test(parts[1])) sessionId = parts[1];
    } else if (parts.length >= 1 && parts[0]) {
      const clean = parts[0].replace(/\.lua$/, "");
      if (clean && clean.length <= 128) slug = clean;
    }
    if (!slug && !sessionId) return;
    const deviceId = url?.searchParams.get("device_id") || req.headers.get("x-device-id") || null;
    await admin.rpc("nova_log_loader_failure", {
      p_reason: message,
      p_loader_slug: slug,
      p_session_id: sessionId,
      p_device_id: deviceId,
    });
  } catch {
    // Telemetry stays silent by design.
  }
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method === "OPTIONS") return response("", 204);
    if (req.method !== "GET") return errorResponse(new Error("METHOD_NOT_ALLOWED"), 405);
    let url: URL | null = null;
    let parts: string[] = [];
    try {
      url = new URL(req.url);
      parts = routeParts(url);
      // Client-consistency fingerprint: hashed at every step, verified by the
      // database at exchange and consume. Stays null when headers are absent.
      const requestUserAgent = req.headers.get("user-agent");
      const uaHashHex = requestUserAgent && requestUserAgent.trim() ? await sha256Hex(requestUserAgent.trim()) : null;

      if (parts[0] === "session") {
        if (parts.length !== 3) throw new Error("CHALLENGE_INVALID_OR_EXPIRED");
        const sessionToken = randomSecret();
        const session = await rpcRow(ctx.supabaseAdmin, "nova_exchange_loader_challenge", {
          p_challenge_id: parts[1], p_challenge_secret: parts[2], p_session_token_hash_hex: await sha256Hex(sessionToken), p_ua_hash_hex: uaHashHex,
        });
        return response(await tryRbxCryptLoader(luaBootstrap(`${PUBLIC_LOADER_ORIGIN}/payload/${session.session_id}/${sessionToken}`, true)));
      }

      if (parts[0] === "payload") {
        if (parts.length !== 3) throw new Error("SESSION_INVALID_OR_REPLAYED");
        const authorization = await rpcRow(ctx.supabaseAdmin, "nova_consume_execution_session", { p_session_id: parts[1], p_session_token: parts[2], p_ua_hash_hex: uaHashHex });
        // Keep old immutable v1 builds executable during rotation, while
        // refusing unknown future formats until this runtime supports them.
        if (![1, 2].includes(Number(authorization.format_version))) throw new Error("BUILD_FORMAT_UNSUPPORTED");
        const { data: artifact, error: storageError } = await ctx.supabaseAdmin.storage.from(BUILD_BUCKET).download(authorization.artifact_storage_path);
        if (storageError || !artifact) throw new Error(storageError?.message || "BUILD_ARTIFACT_NOT_FOUND");
        const bytes = new Uint8Array(await artifact.arrayBuffer());
        if (await sha256Hex(bytes) !== authorization.artifact_hash_hex) throw new Error("BUILD_INTEGRITY_FAILED");
        if (!await verifyManifest(authorization.manifest_hash_hex, authorization.manifest_signature_hex)) throw new Error("BUILD_MANIFEST_INVALID");
        // Per-execution leak watermark (comment-only, no secrets): a dumped
        // payload can be traced to its one-time session/build for revocation.
        // It does NOT authorize anything client-side; a removed watermark still
        // leaves the attacker with a static dump that the next key rotation,
        // HWID binding, execution limits, and killswitch contain server-side.
        const watermark = `-- NovaAuth one-time session ${String(authorization.token_id || parts[1]).slice(0, 8)}… build ${String(authorization.build_id || "").slice(0, 8)}… ${new Date().toISOString()} (unauthorized sharing violates the license; keys are single-HWID and revocable)\n`;
        return response(await tryRbxCryptLoader(watermark + wrapSessionPayload(new TextDecoder().decode(bytes))));
      }

      if (parts.length < 1) throw new Error("LOADER_NOT_FOUND");
      // Keys live in the URL path only. A `?key=` query value is NEVER honored:
      // accepting it would encourage logging/caching long-lived secrets and a
      // `getgenv().KEY="x"`-style injection that skips path validation.
      if (url.searchParams.has("key") || url.searchParams.has("script_key") || url.searchParams.has("apikey")) throw new Error("KEY_MUST_BE_IN_PATH");
      const slug = parts[0].replace(/\.lua$/, "");
      const key = parts[1]?.replace(/\.lua$/, "") || null;
      // Strict input bounds before any RPC: oversized slugs/keys/devices are
      // rejected without touching the database (fail closed, no oracle detail).
      if (slug.length > 128 || (key && key.length > 256)) throw new Error("LOADER_NOT_FOUND");
      // Bare slug with no query string: serve the static stub. Anything with
      // a game_id (or a key segment) is a challenge request, including the
      // stub's own keyless re-entry, so this branch can never loop into
      // itself. Trailing-slash URLs must not be generated: the platform
      // serves the SPA fallback (HTML) for them instead of this function.
      if (parts.length === 1 && !url.searchParams.has("game_id")) {
        return response(await tryRbxCryptLoader(staticStub(slug)));
      }
      const challengeSecret = randomSecret();
      const gameIdRaw = url.searchParams.get("game_id") || req.headers.get("x-game-id");
      const gameId = gameIdRaw && /^\d+$/.test(gameIdRaw) ? Number(gameIdRaw) : null;
      const discordId = url.searchParams.get("discord_id") || req.headers.get("x-discord-id");
      const deviceId = url.searchParams.get("device_id") || requestDeviceId(req);
      if (discordId && discordId.length > 64) throw new Error("DELIVERY_FAILED");
      if (deviceId && deviceId.length > 512) throw new Error("DELIVERY_FAILED");
      // Obfuscated delivery: every bootstrap + payload below passes through
      // tryRbxCryptLoader, including the universal project dispatcher.
      // Resolve order: per-script slug first, then project slug which
      // auto-routes by game.GameId (exact match else universal fallback).
      const secretHashHex = await sha256Hex(challengeSecret);
      let challenge: any = null;
      try {
        challenge = await rpcRow(ctx.supabaseAdmin, "nova_begin_loader_challenge", {
          p_loader_slug: slug,
          p_key: key,
          p_discord_id: discordId,
          p_device_id: deviceId,
          p_game_id: gameId,
          p_secret_hash_hex: secretHashHex,
          p_ua_hash_hex: uaHashHex,
        });
      } catch (scriptError) {
        const scriptMessage = scriptError instanceof Error ? scriptError.message : "";
        if (scriptMessage !== "LOADER_NOT_FOUND") throw scriptError;
        // Project universal dispatcher: checks game id, auto-loads matching
        // game script, falls back to universal script. Throws
        // GAME_NOT_SUPPORTED when nothing matches (fail-closed).
        challenge = await rpcRow(ctx.supabaseAdmin, "nova_begin_project_loader_challenge", {
          p_project_slug: slug,
          p_key: key,
          p_discord_id: discordId,
          p_device_id: deviceId,
          p_game_id: gameId,
          p_secret_hash_hex: secretHashHex,
          p_ua_hash_hex: uaHashHex,
        });
      }
      return response(await tryRbxCryptLoader(luaBootstrap(`${PUBLIC_LOADER_ORIGIN}/session/${challenge.challenge_id}/${challengeSecret}`)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
      const status = message.includes("NOT_FOUND") ? 404 : message.includes("KEY") || message.includes("DEVICE") || message.includes("GAME") || message.includes("SESSION") || message.includes("CHALLENGE") || message.includes("AUTHORIZED") ? 403 : 400;
      await logDeliveryFailure(ctx.supabaseAdmin, req, url, parts, message);
      return errorResponse(error, status);
    }
  }),
};
