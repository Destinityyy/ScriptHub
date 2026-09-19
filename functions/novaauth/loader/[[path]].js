// Cloudflare Pages Function: proxies /novaauth/loader/* to the Supabase
// nova-loader Edge Function. Replaces the Vercel rewrite in vercel.json.

const UPSTREAM_FALLBACK = 'https://jpyqxpvdssamiizfxmzn.supabase.co';

function upstreamBase(env) {
  const raw = env.NEXT_PUBLIC_SUPABASE_URL || UPSTREAM_FALLBACK;
  return String(raw).replace(/\/+$/, '');
}

export async function onRequest({ request, params, env }) {
  const segments = params.path;
  const rest = Array.isArray(segments) ? segments.join('/') : segments || '';
  const incoming = new URL(request.url);
  const target = `${upstreamBase(env)}/functions/v1/nova-loader${rest ? `/${rest}` : ''}${incoming.search}`;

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

  return new Response(upstream.body, { status: upstream.status, headers: upstream.headers });
}
