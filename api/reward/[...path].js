const REWARD_FUNCTION = 'https://jpyqxpvdssamiizfxmzn.supabase.co/functions/v1/nova-reward';

export default async function handler(req, res) {
  const routePath = Array.isArray(req.query.path) ? req.query.path : [req.query.path].filter(Boolean);
  const requestPath = new URL(req.url, 'https://scripthub.online').pathname;
  const fallbackPath = requestPath.split('/api/reward/')[1] || requestPath.split('/reward/')[1] || '';
  const path = routePath.length ? routePath : fallbackPath.split('/').filter(Boolean);
  const target = `${REWARD_FUNCTION}/${path.map(value => encodeURIComponent(value)).join('/')}`;
  const headers = new Headers();
  for (const name of ['accept', 'authorization', 'content-type', 'cookie', 'user-agent', 'x-forwarded-for', 'x-real-ip', 'x-vercel-ip-country', 'cf-ipcountry']) {
    const value = req.headers[name];
    if (value) headers.set(name, Array.isArray(value) ? value.join(',') : value);
  }

  const upstream = await fetch(target, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : req,
    redirect: 'manual',
  });

  const responseHeaders = {};
  for (const [name, value] of upstream.headers.entries()) {
    if (name === 'set-cookie') responseHeaders[name] = value;
    else if (!['content-encoding', 'transfer-encoding', 'connection'].includes(name)) responseHeaders[name] = value;
  }
  responseHeaders['content-type'] = upstream.headers.get('content-type') || 'text/html; charset=utf-8';
  delete responseHeaders['content-security-policy'];
  res.status(upstream.status);
  for (const [name, value] of Object.entries(responseHeaders)) res.setHeader(name, value);
  if (req.method === 'HEAD') return res.end();
  res.send(Buffer.from(await upstream.arrayBuffer()));
}
