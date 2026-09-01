import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const PUBLIC_ORIGIN = "https://scripthub.online/reward";
const encoder = new TextEncoder();

function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
}
function html(body: string, status = 200, headers: HeadersInit = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "text/html; charset=utf-8");
  responseHeaders.set("cache-control", "no-store");
  responseHeaders.set("referrer-policy", "no-referrer");
  responseHeaders.set("x-content-type-options", "nosniff");
  responseHeaders.set("content-security-policy", "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'self'");
  return new Response(body, { status, headers: responseHeaders });
}
const redirect = (url: string, headers: HeadersInit = {}) => new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", ...headers } });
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
  const background = gateway.backgroundUrl ? `background-image:linear-gradient(rgb(12 10 25/${shade}%),rgb(12 10 25/${shade}%)),url('${escapeHtml(gateway.backgroundUrl)}')` : "";
  const keyBlock = status?.scriptKey ? `<section class="key"><span>Your temporary script key</span><code>${escapeHtml(status.scriptKey)}</code><small>Expires ${escapeHtml(new Date(status.expiresAt).toLocaleString())}</small><button onclick="navigator.clipboard.writeText(document.querySelector('code').textContent);this.textContent='Copied'">Copy key</button></section>` : "";
  const stepRows = steps.map((step: any, index: number) => `<li><span>${index + 1}</span><div><strong>${escapeHtml(step.name)}</strong><small>${escapeHtml(String(step.provider).replace("WORKINK", "Work.ink").replace("LINKVERTISE", "Linkvertise").replace("LOOTLABS", "LootLabs"))}</small></div></li>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(project.name)} Rewards</title><style>:root{--a:${accent}}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#0f0d18;color:#f7f5ff;font:15px Inter,ui-sans-serif,system-ui;${background};background-size:cover;background-position:center}.shell{width:min(560px,100%);padding:34px;border:1px solid #ffffff1c;border-radius:26px;background:#171424e8;box-shadow:0 32px 100px #0008;backdrop-filter:blur(20px);animation:up .5s ease both}.brand{display:flex;align-items:center;gap:14px}.brand img{width:48px;height:48px;border-radius:14px}.brand i{display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--a);font-style:normal;font-size:22px;font-weight:900}.brand small,.hero p,li small,.key small{display:block;color:#a9a4bb}.hero{padding:28px 0 18px}.hero h1{margin:0 0 8px;font-size:34px;letter-spacing:-.04em}.hero p{margin:0;line-height:1.55}ol{list-style:none;padding:0;margin:0 0 22px;display:grid;gap:10px}li{display:flex;align-items:center;gap:13px;padding:13px;border:1px solid #ffffff12;border-radius:14px;background:#ffffff08}li>span{display:grid;place-items:center;width:31px;height:31px;border-radius:10px;background:#ffffff0d;color:var(--a);font-weight:800}.start,.key button{width:100%;border:0;border-radius:13px;padding:14px;background:var(--a);color:white;font:inherit;font-weight:800;cursor:pointer;text-decoration:none;display:block;text-align:center;transition:transform .18s,filter .18s}.start:hover,.key button:hover{transform:translateY(-2px);filter:brightness(1.12)}.key{display:grid;gap:10px;padding:18px;border:1px solid var(--a);border-radius:16px;background:#ffffff08}code{overflow-wrap:anywhere;font-size:13px;color:#fff}.waiting{text-align:center;color:#aaa3bd}.footer{margin-top:18px;text-align:center;color:#777084;font-size:12px}@keyframes up{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head><body><main class="shell"><div class="brand">${gateway.logoUrl ? `<img src="${escapeHtml(gateway.logoUrl)}" alt="">` : `<i>N</i>`}<div><small>${escapeHtml(gateway.brandLabel)}</small><strong>${escapeHtml(project.name)}</strong></div></div><section class="hero"><h1>${escapeHtml(gateway.title)}</h1><p>Complete ${steps.length} verified step${steps.length === 1 ? "" : "s"} to receive ${gateway.keyDurationHours} hours of access.</p></section>${keyBlock || `<ol>${stepRows}</ol><a class="start" href="${PUBLIC_ORIGIN}/${encodeURIComponent(gateway.slug)}/start">${status?.active ? "Continue reward" : "Start reward"}</a><p class="waiting" id="status"></p>`}<div class="footer">Secured by Nova Auth · Provider completion is verified server-side</div></main>${keyBlock ? "" : `<script>setInterval(async()=>{try{const r=await fetch(location.pathname+'/status');const d=await r.json();if(d.scriptKey)location.reload();else if(d.message)document.querySelector('#status').textContent=d.message}catch{}},4000)</script>`}</body></html>`;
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

async function verifyStep(step: any, url: URL) {
  const credential: any = await decrypt(step.credential_ciphertext);
  if (step.provider === "LINKVERTISE") { const hash = url.searchParams.get("hash"); if (!hash || !credential.antiBypassToken) throw new Error("LINKVERTISE_VERIFICATION_MISSING"); const verified = await fetch("https://publisher.linkvertise.com/api/v1/anti_bypassing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: credential.antiBypassToken, hash }) }); const body = await verified.json().catch(() => ({})); if (!verified.ok || body.status !== true) throw new Error("LINKVERTISE_VERIFICATION_FAILED"); return `linkvertise:${hash}`; }
  if (step.provider === "WORKINK") { const token = url.searchParams.get("token"); if (!token) throw new Error("WORKINK_TOKEN_MISSING"); const verified = await fetch(`https://work.ink/_api/v2/token/isValid/${encodeURIComponent(token)}?deleteToken=1`); const body = await verified.json().catch(() => null); if (!verified.ok || !(body === true || body?.valid === true)) throw new Error("WORKINK_VERIFICATION_FAILED"); return `workink:${token}`; }
  if (step.provider === "LOOTLABS") { const secret = url.searchParams.get("secret"); if (!credential.callbackSecret || !secret || await sha256Hex(secret) !== await sha256Hex(credential.callbackSecret)) throw new Error("LOOTLABS_CALLBACK_INVALID"); const reference = url.searchParams.get("click_id") || url.searchParams.get("unique_id"); if (!reference) throw new Error("LOOTLABS_REFERENCE_MISSING"); return `lootlabs:${reference}`; }
  throw new Error("REWARD_PROVIDER_UNSUPPORTED");
}

export default {
  fetch: async (req: Request) => {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "REWARD_SERVICE_NOT_CONFIGURED" }, 503);
    const ctx = {
      supabase: createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
      supabaseAdmin: createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    };
    try {
      const url = new URL(req.url); const route = parts(url);
      if (req.method === "OPTIONS") return json({}, 204, { "Access-Control-Allow-Origin": "https://scripthub.online", "Access-Control-Allow-Headers": "authorization, content-type" });
      if (req.method === "POST" && route.length === 0) {
        const actor = await userId(req, ctx.supabaseAdmin); const body = await req.json();
        if (body.action === "save-step") { const credential = body.credential ? await encrypt(body.credential) : null; const callbackHash = body.credential?.callbackSecret ? await sha256Hex(body.credential.callbackSecret) : null; return json(await row(ctx.supabaseAdmin, "nova_service_save_reward_step", { p_actor_id: actor, p_gateway_id: body.gatewayId, p_step_id: body.stepId || null, p_position: Number(body.position), p_name: body.name, p_provider: body.provider, p_provider_url: body.providerUrl, p_credential_ciphertext: credential, p_callback_secret_hash_hex: callbackHash, p_enabled: body.enabled !== false })); }
        if (body.action === "delete-step") { await row(ctx.supabaseAdmin, "nova_service_delete_reward_step", { p_actor_id: actor, p_step_id: body.stepId }); return json({ success: true }); }
        throw new Error("ACTION_NOT_SUPPORTED");
      }

      const slug = route[0]; if (!slug) return json({ service: "nova-reward", status: "ok" });
      const config = await row(ctx.supabaseAdmin, "nova_service_get_reward_public", { p_slug: slug }); if (!config) return html("<h1>Reward not found</h1>", 404);
      let browserId = cookieValue(req, "nova_reward_browser"); const newBrowser = !browserId; if (!browserId) browserId = randomToken();
      const browserHeader = newBrowser ? cookie("nova_reward_browser", browserId) : "";

      if (route[1] === "start") {
        const visit = await row(ctx.supabaseAdmin, "nova_service_begin_reward_visit", { p_slug: slug, p_browser_hash_hex: await sha256Hex(browserId), p_ip_hash_hex: await sha256Hex(req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"), p_user_agent_hash_hex: await sha256Hex(req.headers.get("user-agent") || "unknown"), p_country: req.headers.get("x-vercel-ip-country") || req.headers.get("cf-ipcountry") || null });
        if (!visit?.first_step_id) throw new Error("REWARD_HAS_NO_STEPS");
        const step = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visit.visit_id, p_step_id: visit.first_step_id }); let providerUrl = step.provider_url; if (step.provider === "LOOTLABS") providerUrl = appendQuery(providerUrl, "puid", visit.visit_id);
        const cookies = [browserHeader, cookie("nova_reward_visit", visit.visit_id, 7200)].filter(Boolean).join(", "); return redirect(providerUrl, { "Set-Cookie": cookies });
      }

      if (route[1] === "callback" && route[2]) {
        const visitId = url.searchParams.get("puid") || url.searchParams.get("unique_id") || cookieValue(req, "nova_reward_visit"); if (!visitId) throw new Error("REWARD_VISIT_MISSING");
        const step = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visitId, p_step_id: route[2] }); let reference: string;
        try { reference = await verifyStep(step, url); }
        catch (error) { const { data: visit } = await ctx.supabaseAdmin.from("nova_reward_visits").select("gateway_id").eq("id", visitId).single(); const { data: gateway } = await ctx.supabaseAdmin.from("nova_reward_gateways").select("block_bypass_attempts").eq("id", visit?.gateway_id).single(); if (gateway?.block_bypass_attempts) await ctx.supabaseAdmin.from("nova_reward_visits").update({ status: "BLOCKED", blocked_until: new Date(Date.now() + 86400000).toISOString() }).eq("id", visitId); throw error; }
        const completed = await row(ctx.supabaseAdmin, "nova_service_complete_reward_step", { p_visit_id: visitId, p_step_id: route[2], p_provider_reference_hash_hex: await sha256Hex(reference) });
        if (completed.all_complete) return html(page(config, await issue(ctx.supabaseAdmin, visitId)), 200, browserHeader ? { "Set-Cookie": browserHeader } : {});
        const next = await row(ctx.supabaseAdmin, "nova_service_get_reward_step", { p_visit_id: visitId, p_step_id: completed.next_step_id }); let nextUrl = next.provider_url; if (next.provider === "LOOTLABS") nextUrl = appendQuery(nextUrl, "puid", visitId); return redirect(nextUrl);
      }

      if (route[1] === "status") { const visitId = cookieValue(req, "nova_reward_visit"); if (!visitId) return json({ active: false }); const { data } = await ctx.supabaseAdmin.from("nova_reward_issuances").select("key_ciphertext,expires_at").eq("visit_id", visitId).maybeSingle(); if (!data?.key_ciphertext) return json({ active: true, message: "Waiting for verified provider completion…" }); const secret: any = await decrypt(data.key_ciphertext); return json({ scriptKey: secret.scriptKey, expiresAt: data.expires_at }); }

      const visitId = cookieValue(req, "nova_reward_visit"); let status = null;
      if (visitId) { const { data } = await ctx.supabaseAdmin.from("nova_reward_issuances").select("key_ciphertext,expires_at").eq("visit_id", visitId).maybeSingle(); if (data?.key_ciphertext) { const secret: any = await decrypt(data.key_ciphertext); status = { scriptKey: secret.scriptKey, expiresAt: data.expires_at }; } else status = { active: true }; }
      return html(page(config, status), 200, browserHeader ? { "Set-Cookie": browserHeader } : {});
    } catch (error) { const message = error instanceof Error ? error.message : "REWARD_FAILED"; const status = message.includes("NOT_FOUND") ? 404 : message.includes("AUTH") || message.includes("ACCESS") ? 401 : message.includes("COOLDOWN") || message.includes("BLOCK") || message.includes("LIMIT") ? 429 : 400; return json({ error: message }, status); }
  },
};
