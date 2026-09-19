// Cloudflare Pages Function: proxies /reward/* to the Supabase nova-reward
// Edge Function. Replaces the Vercel rewrite in vercel.json.
// (Pages _redirects cannot proxy to external domains, so a Function is required.)

const UPSTREAM_FALLBACK = 'https://jpyqxpvdssamiizfxmzn.supabase.co';

function upstreamBase(env) {
  const raw = env.NEXT_PUBLIC_SUPABASE_URL || UPSTREAM_FALLBACK;
  return String(raw).replace(/\/+$/, '');
}

export async function onRequest({ request, params, env }) {
  const segments = params.path;
  const rest = Array.isArray(segments) ? segments.join('/') : segments || '';
  const incoming = new URL(request.url);
  const target = `${upstreamBase(env)}/functions/v1/nova-reward${rest ? `/${rest}` : ''}${incoming.search}`;

  const headers = new Headers(request.headers);
  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (publishable) {
    if (!headers.get('apikey')) headers.set('apikey', publishable);
    if (!headers.get('authorization')) headers.set('authorization', `Bearer ${publishable}`);
  }
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp && !headers.get('x-forwarded-for')) headers.set('x-forwarded-for', clientIp);

  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual',
  });

  const out = new Headers(upstream.headers);
  // Keep Vercel parity: reward pages are standalone HTML with strict CSP.
  if ((out.get('content-type') || '').includes('text/html') && !out.get('content-security-policy')) {
    out.set(
      'content-security-policy',
      "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'self'"
    );
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
