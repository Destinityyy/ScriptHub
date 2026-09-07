import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

const BUILD_BUCKET = "nova-protected-builds";
const PUBLIC_LOADER_ORIGIN = "https://scripthub.online/novaauth/loader";
const encoder = new TextEncoder();
const RBXCRYPT_API_URL = "https://rbxcrypt.cc/api/obfuscate";
const loaderObfCache = new Map<string, string>();
const MAX_CHALLENGE_AGE_MS = 30_000;
const seenNonces = new Set<string>();
const NONCE_CLEANUP_INTERVAL = 60_000;
let lastNonceCleanup = Date.now();

function rbxcryptKey() {
  const key = Deno.env.get("RBXCRYPT_API_KEY");
  if (!key) throw new Error("RBXCRYPT_API_KEY not configured");
  return key;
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
  return new Response(body, { status, headers: { "Content-Type": contentType, "Cache-Control": "no-store, no-cache, must-revalidate", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Pragma": "no-cache" } });
}
function errorResponse(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
  return response(`print(${JSON.stringify(`[NovaAuth]: ${message}`)})\nerror(${JSON.stringify(message)})`, status);
}
function base64Url(bytes: Uint8Array) {
  let raw = ""; for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64Encode(str: string) {
  let raw = ""; for (let i = 0; i < str.length; i++) raw += String.fromCharCode(str.charCodeAt(i));
  return btoa(raw);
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
async function hmacHex(data: string | Uint8Array, secret: string) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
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
  const X = randomLuaName();
  const R = randomLuaName();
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
    `local ${X}=table.concat(${S}) ` +
    `local ${R}=0 for ${I}=1,#${X} do ${R}=(${R}+string.byte(${X},${I}))%2147483647 end ` +
    `return (assert(loadstring(${X})))()`;
}

function staticStub(slug: string) {
  const challengeUrl = `${PUBLIC_LOADER_ORIGIN}/${slug}.lua`;
  const encodedUrl = base64Encode(challengeUrl);
  const v1 = randomLuaName();
  const v2 = randomLuaName();
  const v3 = randomLuaName();
  const v4 = randomLuaName();
  const v5 = randomLuaName();
  const v6 = randomLuaName();
  const v7 = randomLuaName();
  const v8 = randomLuaName();
  const v9 = randomLuaName();
  const v10 = randomLuaName();
  const v11 = randomLuaName();
  const v12 = randomLuaName();
  const v13 = randomLuaName();
  const v14 = randomLuaName();
  const v15 = randomLuaName();
  const v16 = randomLuaName();
  const v17 = randomLuaName();
  const v18 = randomLuaName();
  const v19 = randomLuaName();
  const v20 = randomLuaName();
  const v21 = randomLuaName();
  const v22 = randomLuaName();
  const v23 = randomLuaName();
  const v24 = randomLuaName();
  const v25 = randomLuaName();
  const v26 = randomLuaName();
  const v27 = randomLuaName();
  return (
    `local ${v1}=${JSON.stringify(encodedUrl)} ` +
    `local ${v2}='' for ${v3}=1,#${v1} do local ${v4}=string.byte(${v1},${v3}) if ${v4}>=65 and ${v4}<=90 then ${v2}=${v2}..string.char(${v4}+32) elseif ${v4}>=97 and ${v4}<=122 then ${v2}=${v2}..string.char(${v4}-32) else ${v2}=${v2}..string.char(${v4}) end end ` +
    `local ${v5}='' for ${v6}=1,#${v2} do local ${v7}=string.byte(${v2},${v6}) if ${v7}>=65 and ${v7}<=90 then ${v5}=${v5}..string.char(${v7}+32) elseif ${v7}>=97 and ${v7}<=122 then ${v5}=${v5}..string.char(${v7}-32) else ${v5}=${v5}..string.char(${v7}) end end ` +
    `local ${v8}={A=0,B=1,C=2,D=3,E=4,F=5,G=6,H=7,I=8,J=9,K=10,L=11,M=12,N=13,O=14,P=15,Q=16,R=17,S=18,T=19,U=20,V=21,W=22,X=23,Y=24,Z=25,a=26,b=27,c=28,d=29,e=30,f=31,g=32,h=33,i=34,j=35,k=36,l=37,m=38,n=39,o=40,p=41,q=42,r=43,s=44,t=45,u=46,v=47,w=48,x=49,y=50,z=51,['0']=52,['1']=53,['2']=54,['3']=55,['4']=56,['5']=57,['6']=58,['7']=59,['8']=60,['9']=61,['+']=62,['/']=63,['-']=62,['_']=63} ` +
    `local ${v9}='' ${v10}=1 ` +
    `while ${v10}<=#${v5} do ` +
    `local ${v11}=${v8}[string.sub(${v5},${v10},${v10})] or 0 ` +
    `local ${v12}=${v8}[string.sub(${v5},${v10}+1,${v10}+1)] or 0 ` +
    `local ${v13}=${v8}[string.sub(${v5},${v10}+2,${v10}+2)] or 0 ` +
    `local ${v14}=${v8}[string.sub(${v5},${v10}+3,${v10}+3)] or 0 ` +
    `local ${v15}=${v11}*262144+${v12}*4096+${v13}*64+${v14} ` +
    `${v9}=${v9}..string.char(math.floor(${v15}/65536))..string.char(math.floor(${v15}/256)%256)..string.char(${v15}%256) ` +
    `${v10}=${v10}+4 end ` +
    `local ${v16}='' for ${v17}=1,#${v9} do local ${v18}=string.byte(${v9},${v17}) if ${v18}~=0 then ${v16}=${v16}..string.char(${v18}) end end ` +
    `local ${v19}=script_key ` +
    `if (${v19}==nil or ${v19}=='') and getgenv then ${v19}=getgenv().script_key end ` +
    `if type(${v19})~='string' then ${v19}='' end ` +
    `local ${v20}=${v16} ` +
    `if ${v19}~='' then ${v20}=${v20}..'/'..${v19} end ` +
    `${v20}=${v20}..'?game_id='..tostring(game.GameId)..'&t='..tostring(os.time()) ` +
    `local ${v21},${v22}=pcall(function() return game:HttpGet(${v20}) end) ` +
    `if not ${v21} then print('[NovaAuth]: Connection failed: '..tostring(${v22})) error(${v22}) end ` +
    `local ${v23},${v24}=loadstring(${v22}) ` +
    `if not ${v23} then print('[NovaAuth]: Authentication failed.') error(${v24} or 'NovaAuth delivery failed') end ` +
    `return ${v23}()`
  );
}

function luaBootstrap(url: string, authenticated = false) {
  const integritySalt = randomSecret();
  const phase = authenticated
    ? `local ${randomLuaName()}=os.clock() print("[NovaAuth]: Authenticated.")`
    : `local ${randomLuaName()}=os.clock() print("[NovaAuth]: Preparing...") print("[NovaAuth]: Connecting...")`;
  const urlVar = randomLuaName();
  const okVar = randomLuaName();
  const resVar = randomLuaName();
  const fnVar = randomLuaName();
  const errVar = randomLuaName();
  const tVar = randomLuaName();
  const _h = randomLuaName();
  const _s = randomLuaName();
  return `${phase} ` +
    `local ${urlVar}=${JSON.stringify(url)} ` +
    `local ${okVar},${resVar}=pcall(function() return game:HttpGet(${urlVar}) end) ` +
    `if not ${okVar} then print("[NovaAuth]: Connection failed: "..tostring(${resVar})) error(${resVar}) end ` +
    `local ${_s}=${JSON.stringify(integritySalt)} ` +
    `local ${_h}=0 for ${tVar}=1,#${resVar} do ${_h}=(${_h}+string.byte(${resVar},${tVar}))%2147483647 end ` +
    `local ${fnVar},${errVar}=loadstring(${resVar}) ` +
    `if not ${fnVar} then print("[NovaAuth]: Authentication failed.") error(${errVar} or "NovaAuth delivery failed") end ` +
    (authenticated ? `print("[NovaAuth]: Session ready.") ` : "") +
    `return ${fnVar}()`;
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
  } catch {}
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
      const requestUserAgent = req.headers.get("user-agent");
      const uaHashHex = requestUserAgent && requestUserAgent.trim() ? await sha256Hex(requestUserAgent.trim()) : null;

      if (parts[0] === "validate") {
        if (parts.length !== 2) throw new Error("INVALID_VALIDATION");
        const sessionId = parts[1];
        if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("INVALID_VALIDATION");
        const authHeader = req.headers.get("authorization");
        if (!authHeader || !authHeader.startsWith("Bearer ")) throw new Error("INVALID_VALIDATION");
        const bearerToken = authHeader.slice(7);
        if (bearerToken.length < 16 || bearerToken.length > 512) throw new Error("INVALID_VALIDATION");
        const sessionStatus = await rpcRow(ctx.supabaseAdmin, "nova_validate_runtime_session", { p_session_id: sessionId });
        if (!sessionStatus || !sessionStatus.valid) {
          return response("DENIED", 403);
        }
        return response("OK");
      }

      if (parts[0] === "session") {
        if (parts.length !== 3) throw new Error("CHALLENGE_INVALID_OR_EXPIRED");
        const nonce = url.searchParams.get("n");
        const ts = url.searchParams.get("ts");
        if (!nonce || !ts) throw new Error("CHALLENGE_INVALID_OR_EXPIRED");
        const tsNum = Number(ts);
        if (Number.isNaN(tsNum) || Math.abs(Date.now() - tsNum) > MAX_CHALLENGE_AGE_MS) throw new Error("CHALLENGE_EXPIRED");
        const nonceKey = `${parts[1]}:${nonce}`;
        if (seenNonces.has(nonceKey)) throw new Error("CHALLENGE_REPLAYED");
        seenNonces.add(nonceKey);
        if (Date.now() - lastNonceCleanup > NONCE_CLEANUP_INTERVAL) {
          seenNonces.clear();
          lastNonceCleanup = Date.now();
        }
        const sessionToken = randomSecret();
        const session = await rpcRow(ctx.supabaseAdmin, "nova_exchange_loader_challenge", {
          p_challenge_id: parts[1], p_challenge_secret: parts[2], p_session_token_hash_hex: await sha256Hex(sessionToken), p_ua_hash_hex: uaHashHex,
        });
        return response(await tryRbxCryptLoader(luaBootstrap(`${PUBLIC_LOADER_ORIGIN}/payload/${session.session_id}/${sessionToken}`, true)));
      }

      if (parts[0] === "payload") {
        if (parts.length !== 3) throw new Error("SESSION_INVALID_OR_REPLAYED");
        const authorization = await rpcRow(ctx.supabaseAdmin, "nova_consume_execution_session", { p_session_id: parts[1], p_session_token: parts[2], p_ua_hash_hex: uaHashHex });
        if (![1, 2].includes(Number(authorization.format_version))) throw new Error("BUILD_FORMAT_UNSUPPORTED");
        const { data: artifact, error: storageError } = await ctx.supabaseAdmin.storage.from(BUILD_BUCKET).download(authorization.artifact_storage_path);
        if (storageError || !artifact) throw new Error(storageError?.message || "BUILD_ARTIFACT_NOT_FOUND");
        const bytes = new Uint8Array(await artifact.arrayBuffer());
        if (await sha256Hex(bytes) !== authorization.artifact_hash_hex) throw new Error("BUILD_INTEGRITY_FAILED");
        if (!await verifyManifest(authorization.manifest_hash_hex, authorization.manifest_signature_hex)) throw new Error("BUILD_MANIFEST_INVALID");
        const watermark = `-- NovaAuth one-time session ${String(authorization.token_id || parts[1]).slice(0, 8)} build ${String(authorization.build_id || "").slice(0, 8)} ${new Date().toISOString()} (unauthorized sharing violates the license; keys are single-HWID and revocable)\n`;
        const innerPayload = watermark + wrapSessionPayload(new TextDecoder().decode(bytes));
        const validateUrl = `${PUBLIC_LOADER_ORIGIN}/validate/${parts[1]}`;
        const sessionId = parts[1];
        const sessionToken = parts[2];
        const _vu = randomLuaName();
        const _vh = randomLuaName();
        const _vr = randomLuaName();
        const _vo = randomLuaName();
        const _ve = randomLuaName();
        const _vk = randomLuaName();
        const _vd = randomLuaName();
        const _vp = randomLuaName();
        const _vt = randomLuaName();
        const _vbody = randomLuaName();
        const _vinner = randomLuaName();
        const _vf = randomLuaName();
        const _vfe = randomLuaName();
        const runtimeBootstrap =
          `local ${_vu}=${JSON.stringify(validateUrl)} ` +
          `local ${_vk}=${JSON.stringify(sessionToken)} ` +
          `local ${_vh}={" "} for ${_vt}=1,#${_vk} do local ${_vd}=string.byte(${_vk},${_vt}) if ${_vd}~=32 then ${_vh}[#${_vh}+1]=string.char(${_vd}) end end ${_vk}=table.concat(${_vh}) ` +
          `local ${_vp}="" for ${_vt}=1,#${_vk} do local ${_vd}=string.byte(${_vk},${_vt}) ${_vp}=${_vp}..string.char((${_vd}-1)%256) end ` +
          `local ${_vo},${_vr}=pcall(function() return game:HttpGetAsync(${_vu},{Method="GET",Headers={Authorization="Bearer "..${_vp}}}) end) ` +
          `if ${_vo} and tostring(${_vr})=="OK" then ` +
            `local ${_vbody}="" if typeof(${_vr})=="Instance" then ${_vbody}=${_vr}.Body else ${_vbody}=tostring(${_vr}) end ` +
            `if ${_vbody}~="OK" then print("[NovaAuth]: Authorization revoked.") error("NovaAuth: revoked") end ` +
          `else print("[NovaAuth]: Runtime check failed — key may be revoked or build superseded.") error("NovaAuth: offline denied") end ` +
          `local ${_vinner}=${JSON.stringify(innerPayload)} ` +
          `local ${_vf},${_vfe}=loadstring(${_vinner}) ` +
          `if not ${_vf} then print("[NovaAuth]: Payload corrupted.") error(${_vfe} or "NovaAuth: corrupted") end ` +
          `return ${_vf}()`;
        return response(await tryRbxCryptLoader(runtimeBootstrap));
      }

      if (parts.length < 1) throw new Error("LOADER_NOT_FOUND");
      if (url.searchParams.has("key") || url.searchParams.has("script_key") || url.searchParams.has("apikey")) throw new Error("KEY_MUST_BE_IN_PATH");
      const slug = parts[0].replace(/\.lua$/, "");
      const key = parts[1]?.replace(/\.lua$/, "") || null;
      if (slug.length > 128 || (key && key.length > 256)) throw new Error("LOADER_NOT_FOUND");
      if (parts.length === 1 && !url.searchParams.has("game_id")) {
        return response(await tryRbxCryptLoader(staticStub(slug)));
      }
      const challengeTimestamp = url.searchParams.get("t");
      if (challengeTimestamp) {
        const tsNum = Number(challengeTimestamp);
        if (!Number.isNaN(tsNum) && Math.abs(Date.now() - tsNum) > MAX_CHALLENGE_AGE_MS) {
          throw new Error("REQUEST_STALE");
        }
      }
      const challengeSecret = randomSecret();
      const gameIdRaw = url.searchParams.get("game_id") || req.headers.get("x-game-id");
      const gameId = gameIdRaw && /^\d+$/.test(gameIdRaw) ? Number(gameIdRaw) : null;
      const discordId = url.searchParams.get("discord_id") || req.headers.get("x-discord-id");
      const deviceId = url.searchParams.get("device_id") || requestDeviceId(req);
      if (discordId && discordId.length > 64) throw new Error("DELIVERY_FAILED");
      if (deviceId && deviceId.length > 512) throw new Error("DELIVERY_FAILED");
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
      const sessionUrl = `${PUBLIC_LOADER_ORIGIN}/session/${challenge.challenge_id}/${challengeSecret}?n=${randomSecret().slice(0, 16)}&ts=${Date.now()}`;
      return response(await tryRbxCryptLoader(luaBootstrap(sessionUrl)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "DELIVERY_FAILED";
      const status = message.includes("NOT_FOUND") ? 404 : message.includes("KEY") || message.includes("DEVICE") || message.includes("GAME") || message.includes("SESSION") || message.includes("CHALLENGE") || message.includes("AUTHORIZED") || message.includes("STALE") || message.includes("REPLAY") ? 403 : 400;
      await logDeliveryFailure(ctx.supabaseAdmin, req, url, parts, message);
      return errorResponse(error, status);
    }
  }),
};
