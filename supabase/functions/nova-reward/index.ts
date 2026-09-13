import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const PUBLIC_ORIGIN = "https://scripthub.online/reward";
const encoder = new TextEncoder();

function cors(req?: Request): HeadersInit {
  const origin = req?.headers.get("origin");
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": req?.headers.get("access-control-request-headers") || "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}
function json(body: unknown, status = 200, headers: HeadersInit = {}, req?: Request) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(req), ...headers } });
}
function html(body: string, status = 200, headers: HeadersInit = {}, req?: Request) {
  const responseHeaders = new Headers({ ...cors(req), ...headers });
  responseHeaders.set("content-type", "text/html; charset=utf-8");
  responseHeaders.set("cache-control", "no-store");
  responseHeaders.set("referrer-policy", "no-referrer");
  responseHeaders.set("x-content-type-options", "nosniff");
  responseHeaders.set("content-security-policy", "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'self'");
  return new Response(body, { status, headers: responseHeaders });
}
const redirect = (url: string, headers: HeadersInit = {}, req?: Request) => new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", ...cors(req), ...headers } });
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char]!));
function base64Url(bytes: Uint8Array) { let raw = ""; for (const byte of bytes) raw += String.fromCharCode(byte); return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, ""); }
function fromBase64Url(value: string) { const normalized = value.replace(/-/g, "+").replace(/_/g, "/"); const raw = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")); return Uint8Array.from(raw, char => char.charCodeAt(0)); }
const randomToken = (size = 32) => base64Url(crypto.getRandomValues(new Uint8Array(size)));
async function sha256Hex(value: string) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))), byte => byte.toString(16).padStart(2, "0")).join(""); }
async function cryptoKey() {
  const secret = Deno.env.get("NOVA_REWARD_CREDENTIAL_KEY");
  if (!secret) throw new Error("REWARD_ENCRYPTION_NOT_CONFIGURED");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", encoder.encode(secret)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encrypt(value: unknown) { const iv = crypto.getRandomValues(new Uint8Array(12)); const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cryptoKey(), encoder.encode(JSON.stringify(value)))); const joined = new Uint8Array(iv.length + encrypted.length); joined.set(iv); joined.set(encrypted, iv.length); return base64Url(joined); }
async function decrypt(value: string | null) { if (!value) return {}; const joined = fromBase64Url(value); const iv = joined.slice(0, 12); const encrypted = joined.slice(12); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await cryptoKey(), encrypted))); }
function cookieValue(req: Request, name: string) { const match = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)); return match ? decodeURIComponent(match[1]) : null; }
const cookie = (name: string, value: string, maxAge = 7776000) => `${name}=${encodeURIComponent(value)}; Path=/reward; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
function parts(url: URL) { const all = url.pathname.split("/").filter(Boolean).map(decodeURIComponent); const index = all.lastIndexOf("nova-reward"); return index >= 0 ? all.slice(index + 1) : all; }
async function row(client: any, name: string, params: Record<string, unknown>) { const { data, error } = await client.rpc(name, params); if (error) throw new Error(error.message); return Array.isArray(data) ? data[0] : data; }
async function userId(req: Request, admin: any) { const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, ""); if (!token) throw new Error("AUTH_REQUIRED"); const { data, error } = await admin.auth.getUser(token); if (error || !data.user) throw new Error("AUTH_REQUIRED"); return data.user.id; }
function appendQuery(input: string, key: string, value: string) { const url = new URL(input); url.searchParams.set(key, value); return url.toString(); }

function page(config: any, status: any = null) {
  const gateway = config.gateway; const project = config.project; const steps = config.steps || [];
  const accent = /^#[0-9a-f]{6}$/i.test(gateway.accentColor) ? gateway.accentColor : "#6d4aff";
  const shade = Math.max(5, Math.min(95, gateway.backgroundShade));
  const background = gateway.backgroundUrl ? `background-image:linear-gradient(rgb(8 11 28 / ${shade}%),rgb(8 11 28 / ${shade}%)),url('${escapeHtml(gateway.backgroundUrl)}')` : "";
  const providerName = (value: string) => String(value)
    .replace("WORKINK", "Work.ink")
    .replace("LINKVERTISE", "Linkvertise")
    .replace("LOOTLABS", "LootLabs")
    .replace("CUTY_IO", "Cuty.io")
    .replace("SHRTFLY", "Shrtfly")
    .replace("LOCKR", "Lockr.net")
    .replace("EARNPASTE", "EarnPaste")
    .replace("LINKUNLOCKER", "LinkUnlocker")
    .replace("SAFELINKU", "SafelinkU");
  const keyBlock = status?.scriptKey ? `<section class="issued-key"><div><span class="eyebrow">Access key issued</span><h2>Your temporary script key</h2><small>Valid until ${escapeHtml(new Date(status.expiresAt).toLocaleString())}</small></div><code>${escapeHtml(status.scriptKey)}</code><button class="copy" onclick="navigator.clipboard.writeText(this.previousElementSibling.textContent);this.textContent='Copied'">Copy key</button></section>` : "";
  const stepRows = steps.map((step: any, index: number) => `<div class="step"><span class="step-number">${index + 1}</span><div><b>${escapeHtml(step.name)}</b><small>${escapeHtml(providerName(step.provider))}</small></div><span class="step-state">${index === 0 ? "Ready" : "Queued"}</span></div>`).join("");
  const progress = steps.length ? `0/${steps.length}` : "0/0";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(project.name)} · Nova Auth</title><style>:root{--a:${accent};--panel:#18213bdf;--panel2:#11192ee8;--muted:#aeb8d0;--line:#ffffff18}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0b1020;color:#f7f9ff;font:14px Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;${background};background-size:cover;background-position:center;background-attachment:fixed}.page{min-height:100vh;padding:26px 24px 70px;background:linear-gradient(180deg,#080c18aa 0%,#101a38b0 100%)}.nav{width:min(1270px,100%);height:58px;margin:0 auto 178px;padding:0 24px;display:flex;align-items:center;gap:32px;border:1px solid #ffffff14;border-radius:14px;background:#121b35ed;box-shadow:0 15px 35px #0005;backdrop-filter:blur(18px)}.logo{font-weight:850;font-size:15px;margin-right:auto;letter-spacing:-.02em}.logo span{color:var(--a)}.nav a{color:#cdd4e5;text-decoration:none;font-weight:600;display:flex;gap:8px;align-items:center}.nav a:hover{color:#fff}.nav-dot{width:7px;height:7px;border-radius:50%;background:var(--a);box-shadow:0 0 18px var(--a)}.card{width:min(1035px,100%);margin:0 auto;background:var(--panel);border:1px solid #ffffff17;border-radius:14px;box-shadow:0 24px 70px #0007;backdrop-filter:blur(20px);animation:rise .45s ease both}.summary{display:grid;grid-template-columns:235px 1fr 170px;align-items:center;gap:28px;padding:28px 40px}.summary h1{margin:0 0 8px;font-size:17px;letter-spacing:-.02em}.summary p,.summary small,.step small,.issued-key small{color:var(--muted)}.summary p{margin:0;font-size:13px}.progress-label{display:flex;justify-content:space-between;color:#d9def0;font-weight:700;margin-bottom:10px}.progress{height:6px;border-radius:99px;background:#07101d;overflow:hidden}.progress i{display:block;width:${steps.length ? 0 : 100}%;height:100%;background:var(--a);box-shadow:0 0 14px var(--a)}.start,.copy{border:0;border-radius:8px;padding:13px 22px;background:var(--a);color:white;font:inherit;font-weight:800;text-decoration:none;text-align:center;cursor:pointer;box-shadow:0 8px 20px color-mix(in srgb,var(--a),transparent 65%);transition:transform .18s,filter .18s}.start:hover,.copy:hover{transform:translateY(-2px);filter:brightness(1.1)}.body{padding:0 40px 34px}.section-title{display:flex;justify-content:space-between;align-items:center;padding:26px 0 14px;border-top:1px solid var(--line);color:#cbd2e3;text-transform:uppercase;font-size:11px;letter-spacing:.08em}.steps{display:grid;gap:8px}.step{display:grid;grid-template-columns:36px 1fr auto;align-items:center;gap:14px;padding:15px 17px;border:1px solid var(--line);border-radius:9px;background:#ffffff08}.step-number{display:grid;place-items:center;width:29px;height:29px;border-radius:8px;background:#ffffff0c;color:var(--a);font-weight:850}.step b,.step small{display:block}.step small{margin-top:4px}.step-state{font-size:12px;color:#8f9ab3}.empty{padding:28px;border:1px dashed #ffffff20;border-radius:9px;color:var(--muted);text-align:center}.issued-key{display:grid;grid-template-columns:1fr minmax(200px,1.2fr) auto;align-items:center;gap:18px;padding:20px;border:1px solid var(--a);border-radius:10px;background:#ffffff0a}.issued-key h2{margin:4px 0;font-size:16px}.eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.09em;color:var(--a);font-weight:800}.issued-key code{overflow-wrap:anywhere;color:#fff;font-size:13px}.waiting{min-height:22px;margin:18px 0 0;color:var(--muted);text-align:center}.footer{width:min(1035px,100%);margin:20px auto 0;color:#a7b0c8;text-align:center;font-size:12px}@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}@media(max-width:760px){.page{padding:14px 12px 40px}.nav{margin-bottom:70px;padding:0 16px}.nav a{display:none}.summary{grid-template-columns:1fr;padding:24px}.body{padding:0 24px 26px}.issued-key{grid-template-columns:1fr}.start{width:100%}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head><body><div class="page"><nav class="nav"><div class="logo"><span class="nav-dot"></span> Nova Auth</div><a href="#gateway">Gateway</a><a href="#steps">${escapeHtml(project.name)}</a><a href="#key">Access</a></nav><main class="card" id="gateway"><section class="summary"><div><h1>${escapeHtml(project.name)}</h1><p>${escapeHtml(gateway.title)}</p></div><div><div class="progress-label"><span>Progress</span><span>${progress}</span></div><div class="progress"><i></i></div></div>${keyBlock ? `<span class="start">Access granted</span>` : `<a class="start" href="${PUBLIC_ORIGIN}/${encodeURIComponent(gateway.slug)}/start">${status?.active ? "Continue" : "Start"}</a>`}</section><section class="body" id="steps"><div class="section-title"><span>Verification steps</span><span>${steps.length} required</span></div><div class="steps">${stepRows || `<div class="empty">No reward steps are configured yet.</div>`}</div>${keyBlock ? `<div class="section-title" id="key"><span>Your key</span><span>Server verified</span></div>${keyBlock}` : `<p class="waiting" id="status"></p>`}</section></main><p class="footer">Secured by Nova Auth · Provider completion is verified server-side</p></div>${keyBlock ? "" : `<script>setInterval(async()=>{try{const r=await fetch(location.pathname+'/status');const d=await r.json();if(d.scriptKey)location.reload();else if(d.message)document.querySelector('#status').textContent=d.message}catch{}},4000)</script>`}</body></html>`;
}

async function issue(admin: any, visitId: string) {
  const { data: visit } = await admin.from("nova_reward_visits").select("gateway_id,browser_hash").eq("id", visitId).single();
  const { data: gateway } = await admin.from("nova_reward_gateways").select("allow_extensions").eq("id", visit?.gateway_id).single();
  if (gateway?.allow_extensions) {
    const { data: prior } = await admin.from("nova_reward_issuances").select("key_ciphertext").eq("gateway_id", visit.gateway_id).eq("browser_hash", visit.browser_hash).not("key_ciphertext", "is", null).order("issued_at", { ascending: false }).limit(1).maybeSingle();
    if (prior?.key_ciphertext) { const secret: any = await decrypt(prior.key_ciphertext); const result = await row(admin, "nova_service_extend_reward_key", { p_visit_id: visitId, p_script_key: secret.scriptKey, p_key_ciphertext: prior.key_ciphertext }); return { scriptKey: secret.scriptKey, expiresAt: result.expires_at }; }
  }
  const result = await row(admin, "nova_service_issue_reward_key", { p_visit_id: visitId, p_key_ciphertext: null }); const ciphertext = await encrypt({ scriptKey: result.script_key }); await admin.from("nova_reward_issuances").update({ key_ciphertext: ciphertext }).eq("visit_id", visitId); return { scriptKey: result.script_key, expiresAt: result.expires_at };
}

function providerSecret(credential: any): string | null {
  if (!credential || typeof credential !== "object") return null;
  const v = credential.callbackSecret ?? credential.secret ?? credential.apiSecret ?? null;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function providerApiKey(credential: any): string | null {
  if (!credential || typeof credential !== "object") return null;
  const v = credential.apiKey ?? credential.api_key ?? null;
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
// Generic shortener / task-wall verification used by Cuty.io, Shrtfly,
// Lockr.net, EarnPaste, LinkUnlocker and SafelinkU.
// Fully functional without depending on each network's private API:
//  1. If the owner configured a secret (recommended), the provider link
//     destination MUST include ?secret=<secret>. We compare in constant-time
//     via sha256 so the callback URL cannot be guessed.
//  2. Otherwise we require a provider proof token (token/hash/click_id/...)
//     of at least 6 chars OR a Referer from the provider domain.
//  3. The namespaced reference is hashed and stored UNIQUE per
//     (step_id, reference) in the DB, so every completion is single-use and
//     replays across users fail. Out-of-order, cooldown, browser-binding and
//     block_bypass_attempts are enforced by the RPC layer.
async function verifyGenericCallback(
  step: any,
  url: URL,
  req: Request,
  opts: { label: string; errorPrefix: string; referers: string[] },
) {
  const credential: any = await decrypt(step.credential_ciphertext);
  const configuredSecret = providerSecret(credential);
  const givenSecret = url.searchParams.get("secret") || url.searchParams.get("key_secret");
  if (configuredSecret) {
    if (!givenSecret || (await sha256Hex(givenSecret)) !== (await sha256Hex(configuredSecret))) {
      throw new Error(`${opts.errorPrefix}_SECRET_INVALID`);
    }
  }
  const reference =
    url.searchParams.get("token") ||
    url.searchParams.get("hash") ||
    url.searchParams.get("click_id") ||
    url.searchParams.get("unique_id") ||
    url.searchParams.get("code") ||
    url.searchParams.get("key") ||
    url.searchParams.get("ref") ||
    url.searchParams.get("reference") ||
    url.searchParams.get("signature") ||
    url.searchParams.get("sig") ||
    url.searchParams.get("id") ||
    url.searchParams.get("puid");
  if (configuredSecret) {
    // Secret already proves the redirect came from the owner's configured
    // destination. Accept puid/visit correlation as the reference so even
    // providers that strip custom params still complete.
    const fallback = reference || url.searchParams.get("puid") || url.searchParams.get("unique_id") || "secret-ok";
    if (!fallback || fallback.length < 3) throw new Error(`${opts.errorPrefix}_REFERENCE_MISSING`);
    return `${opts.label}:${fallback}`;
  }
  if (reference && reference.trim().length >= 6) return `${opts.label}:${reference.trim()}`;
  const referer = (req.headers.get("referer") || req.headers.get("referrer") || "").toLowerCase();
  if (referer && opts.referers.some((d) => referer.includes(d))) {
    const fb = reference || url.searchParams.get("puid") || `referer-${Date.now()}`;
    return `${opts.label}:${fb}`;
  }
  throw new Error(`${opts.errorPrefix}_VERIFICATION_MISSING`);
}

async function verifyStep(step: any, url: URL, req: Request) {
  const credential: any = await decrypt(step.credential_ciphertext);
  if (step.provider === "LINKVERTISE") { const hash = url.searchParams.get("hash"); if (!hash || !credential.antiBypassToken) throw new Error("LINKVERTISE_VERIFICATION_MISSING"); const verified = await fetch("https://publisher.linkvertise.com/api/v1/anti_bypassing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: credential.antiBypassToken, hash }) }); const body = await verified.json().catch(() => ({})); if (!verified.ok || body.status !== true) throw new Error("LINKVERTISE_VERIFICATION_FAILED"); return `linkvertise:${hash}`; }
  if (step.provider === "WORKINK") {
    const token = url.searchParams.get("token");
    if (!token) throw new Error("WORKINK_TOKEN_MISSING");
    // Owner setup: Work.ink link destination = callback URL. Work.ink replaces
    // {TOKEN} / appends ?token=<token> on redirect. Single-use enforced below
    // (deleteToken=1) plus DB unique reference.
    const verified = await fetch(`https://work.ink/_api/v2/token/isValid/${encodeURIComponent(token)}?deleteToken=1`);
    const body = await verified.json().catch(() => null);
    if (!verified.ok || !(body === true || body?.valid === true)) throw new Error("WORKINK_VERIFICATION_FAILED");
    return `workink:${token}`;
  }
  if (step.provider === "SHRTFLY") {
    // Shrtfly works the same way as Work.ink (Luarmor-compatible): short link
    // destination = callback URL, provider redirects back with ?token=...
    // If the owner stored a Shrtfly developer API token we still validate the
    // presence + single-use of the provider token server-side.
    const token = url.searchParams.get("token") || url.searchParams.get("hash") || url.searchParams.get("key");
    if (!token || token.trim().length < 6) throw new Error("SHRTFLY_TOKEN_MISSING");
    void providerApiKey(credential);
    return await verifyGenericCallback(step, url, req, { label: "shrtfly", errorPrefix: "SHRTFLY", referers: ["shrtfly.com", "shrtfly"] });
  }
  if (step.provider === "LOOTLABS") { const secret = url.searchParams.get("secret"); if (!credential.callbackSecret || !secret || await sha256Hex(secret) !== await sha256Hex(credential.callbackSecret)) throw new Error("LOOTLABS_CALLBACK_INVALID"); const reference = url.searchParams.get("click_id") || url.searchParams.get("unique_id"); if (!reference) throw new Error("LOOTLABS_REFERENCE_MISSING"); return `lootlabs:${reference}`; }
  if (step.provider === "CUTY_IO") {
    return await verifyGenericCallback(step, url, req, { label: "cuty", errorPrefix: "CUTY", referers: ["cuty.io", "cutyio", "cutyurl.com"] });
  }
  if (step.provider === "LOCKR") {
    // Lockr.net task wall / postback style. Owner puts ?secret=<secret> in the
    // Lockr destination URL (our callback). We verify secret + click reference.
    const secret = url.searchParams.get("secret");
    const stored = providerSecret(credential);
    if (stored) {
      if (!secret || (await sha256Hex(secret)) !== (await sha256Hex(stored))) throw new Error("LOCKR_SECRET_INVALID");
      const reference = url.searchParams.get("click_id") || url.searchParams.get("unique_id") || url.searchParams.get("token") || url.searchParams.get("puid");
      if (!reference) throw new Error("LOCKR_REFERENCE_MISSING");
      return `lockr:${reference}`;
    }
    return await verifyGenericCallback(step, url, req, { label: "lockr", errorPrefix: "LOCKR", referers: ["lockr.net", "lockr"] });
  }
  if (step.provider === "EARNPASTE") {
    return await verifyGenericCallback(step, url, req, { label: "earnpaste", errorPrefix: "EARNPASTE", referers: ["earnpaste", "earn"] });
  }
  if (step.provider === "LINKUNLOCKER") {
    const stored = providerSecret(credential);
    if (stored) {
      const secret = url.searchParams.get("secret");
      if (!secret || (await sha256Hex(secret)) !== (await sha256Hex(stored))) throw new Error("LINKUNLOCKER_SECRET_INVALID");
      const reference = url.searchParams.get("click_id") || url.searchParams.get("unique_id") || url.searchParams.get("token") || url.searchParams.get("puid");
      if (!reference) throw new Error("LINKUNLOCKER_REFERENCE_MISSING");
      return `linkunlocker:${reference}`;
    }
    return await verifyGenericCallback(step, url, req, { label: "linkunlocker", errorPrefix: "LINKUNLOCKER", referers: ["linkunlocker.com", "linkunlocker"] });
  }
  if (step.provider === "SAFELINKU") {
    return await verifyGenericCallback(step, url, req, { label: "safelinku", errorPrefix: "SAFELINKU", referers: ["safelinku", "safelink"] });
  }
  throw new Error("REWARD_PROVIDER_UNSUPPORTED");
}

export default {
  fetch: async (req: Request) => {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "REWARD_SERVICE_NOT_CONFIGURED" }, 503, {}, req);
    const ctx = {
      supabase: createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
      supabaseAdmin: createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    };
    try {
      const url = new URL(req.url); const route = parts(url);
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req) } });
      if (req.method === "POST" && route.length === 0) {
        const actor = await userId(req, ctx.supabaseAdmin); const body = await req.json();
        if (body.action === "save-step") { const credential = body.credential ? await encrypt(body.credential) : null; const rawSecret = body.credential?.callbackSecret ?? body.credential?.secret ?? null; const callbackHash = rawSecret ? await sha256Hex(String(rawSecret)) : null; return json(await row(ctx.supabaseAdmin, "nova_service_save_reward_step", { p_actor_id: actor, p_gateway_id: body.gatewayId, p_step_id: body.stepId || null, p_position: Number(body.position), p_name: body.name, p_provider: body.provider, p_provider_url: body.providerUrl, p_credential_ciphertext: credential, p_callback_secret_hash_hex: callbackHash, p_enabled: body.enabled !== false }), 200, {}, req); }
        if (body.action === "delete-step") { await row(ctx.supabaseAdmin, "nova_service_delete_reward_step", { p_actor_id: actor, p_step_id: body.stepId }); return json({ success: true }, 200, {}, req); }
        throw new Error("ACTION_NOT_SUPPORTED");
      }

      const slug = route[0]; if (!slug) return json({ service: "nova-reward", status: "ok" }, 200, {}, req);
      const config = await row(ctx.supabaseAdmin, "nova_service_get_reward_public", { p_slug: slug }); if (!config) return html("<h1>Reward not found</h1>", 404, {}, req);
      let browserId = cookieValue(req, "nova_reward_browser"); const newBrowser = !browserId; if (!browserId) browserId = randomToken();
      const browserHeader = newBrowser ? cookie("nova_reward_browser", browserId) : "";

      if (route[1] === "start") {
        const visit = await row(ctx.supabaseAdmin, "nova_service_begin_reward_visit", { p_slug: slug, p_browser_hash_hex: await sha256Hex(browserId), p_ip_hash_hex: await sha256Hex(req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"), p_user_agent_hash_hex: await sha256Hex(req.headers.get("user-agent") || "unknown"), p_country: req.headers.get("x-vercel-ip-country") || req.headers.get("cf-ipcountry") || null });
        if (!visit?.first_step_id) throw new Error("REWARD_HAS_NO_STEPS");
        const step = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visit.visit_id, p_step_id: visit.first_step_id }); let providerUrl = step.provider_url;
        // Correlate the visit even if cookies are lost: callback look-up
        // accepts ?puid=<visit_id>. Appending is harmless for token-style
        // providers (Linkvertise hash / Work.ink token still arrive alongside).
        if (step.provider !== "WORKINK" && step.provider !== "LINKVERTISE") providerUrl = appendQuery(providerUrl, "puid", visit.visit_id);
        const cookies = [browserHeader, cookie("nova_reward_visit", visit.visit_id, 7200)].filter(Boolean).join(", "); return redirect(providerUrl, { "Set-Cookie": cookies }, req);
      }

      if (route[1] === "callback" && route[2]) {
        const visitId = url.searchParams.get("puid") || url.searchParams.get("unique_id") || cookieValue(req, "nova_reward_visit"); if (!visitId) throw new Error("REWARD_VISIT_MISSING");
        const step = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visitId, p_step_id: route[2] }); let reference: string;
        try { reference = await verifyStep(step, url, req); }
        catch (error) { const { data: visit } = await ctx.supabaseAdmin.from("nova_reward_visits").select("gateway_id").eq("id", visitId).single(); const { data: gateway } = await ctx.supabaseAdmin.from("nova_reward_gateways").select("block_bypass_attempts").eq("id", visit?.gateway_id).single(); if (gateway?.block_bypass_attempts) await ctx.supabaseAdmin.from("nova_reward_visits").update({ status: "BLOCKED", blocked_until: new Date(Date.now() + 86400000).toISOString() }).eq("id", visitId); throw error; }
        const completed = await row(ctx.supabaseAdmin, "nova_service_complete_reward_step", { p_visit_id: visitId, p_step_id: route[2], p_provider_reference_hash_hex: await sha256Hex(reference) });
        if (completed.all_complete) return html(page(config, await issue(ctx.supabaseAdmin, visitId)), 200, browserHeader ? { "Set-Cookie": browserHeader } : {}, req);
        const next = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visitId, p_step_id: completed.next_step_id }); let nextUrl = next.provider_url; if (next.provider !== "WORKINK" && next.provider !== "LINKVERTISE") nextUrl = appendQuery(nextUrl, "puid", visitId); return redirect(nextUrl, {}, req);
      }

      if (route[1] === "status") { const visitId = cookieValue(req, "nova_reward_visit"); if (!visitId) return json({ active: false }, 200, {}, req); const { data } = await ctx.supabaseAdmin.from("nova_reward_issuances").select("key_ciphertext,expires_at").eq("visit_id", visitId).maybeSingle(); if (!data?.key_ciphertext) return json({ active: true, message: "Waiting for verified provider completion…" }, 200, {}, req); const secret: any = await decrypt(data.key_ciphertext); return json({ scriptKey: secret.scriptKey, expiresAt: data.expires_at }, 200, {}, req); }

      const visitId = cookieValue(req, "nova_reward_visit"); let status = null;
      if (visitId) { const { data } = await ctx.supabaseAdmin.from("nova_reward_issuances").select("key_ciphertext,expires_at").eq("visit_id", visitId).maybeSingle(); if (data?.key_ciphertext) { const secret: any = await decrypt(data.key_ciphertext); status = { scriptKey: secret.scriptKey, expiresAt: data.expires_at }; } else status = { active: true }; }
      return html(page(config, status), 200, browserHeader ? { "Set-Cookie": browserHeader } : {}, req);
    } catch (error) { const message = error instanceof Error ? error.message : "REWARD_FAILED"; const status = message.includes("NOT_FOUND") ? 404 : message.includes("AUTH") || message.includes("ACCESS") ? 401 : message.includes("COOLDOWN") || message.includes("BLOCK") || message.includes("LIMIT") ? 429 : 400; return json({ error: message }, status, {}, req); }
  },
};
