// Cloudflare Worker entry for the scripthub static site (Workers Builds).
// Serves ./dist as static assets and handles the routes Vercel used to own:
// - /reward/*          -> proxy to Supabase nova-reward Edge Function
// - /novaauth/loader/* -> proxy to Supabase nova-loader Edge Function
// - /novaauth/* routes -> SPA fallback to /novaauth/index.html
// - all other routes   -> static asset, else SPA fallback to /index.html

const SUPABASE_FALLBACK = 'https://jpyqxpvdssamiizfxmzn.supabase.co';
const REWARD_CSP =
  "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'self'";

async function proxy(request, env, upstreamPath, strictCsp) {
  const base = String(env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_FALLBACK).replace(/\/+$/, '');
  const headers = new Headers(request.headers);
  headers.delete('host');
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (key) {
    if (!headers.get('apikey')) headers.set('apikey', key);
    if (!headers.get('authorization')) headers.set('authorization', `Bearer ${key}`);
  }
  const ip = request.headers.get('cf-connecting-ip');
  if (ip && !headers.get('x-forwarded-for')) headers.set('x-forwarded-for', ip);

  const upstream = await fetch(`${base}/${upstreamPath}`, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual',
  });

  const out = new Headers(upstream.headers);
  if (strictCsp && (out.get('content-type') || '').includes('text/html') && !out.get('content-security-policy')) {
    out.set('content-security-policy', REWARD_CSP);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/reward' || path.startsWith('/reward/')) {
      const rest = path === '/reward' ? '' : path.slice('/reward/'.length);
      return proxy(request, env, `functions/v1/nova-reward${rest ? `/${rest}` : ''}${url.search}`, true);
    }

    if (path.startsWith('/novaauth/loader/')) {
      const rest = path.slice('/novaauth/loader/'.length);
      return proxy(request, env, `functions/v1/nova-loader${rest ? `/${rest}` : ''}${url.search}`, false);
    }

    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) return asset;
    // Missing file with an extension is a real 404 — don't mask it as HTML.
    if (/\/[^/]*\.[a-z0-9]+$/i.test(path)) return asset;

    const fallback = path.startsWith('/novaauth') ? '/novaauth/index.html' : '/index.html';
    return env.ASSETS.fetch(new Request(new URL(fallback, url).toString(), request));
  },
};
