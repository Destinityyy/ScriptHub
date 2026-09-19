// Cloudflare Pages Function: SPA fallback for /novaauth/*.
// Serves /novaauth/index.html for route-like paths while letting real
// static assets (app.js, style.css, images, ...) and the more specific
// /novaauth/loader/* proxy pass through untouched.

export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  if (url.pathname.startsWith('/novaauth/loader/')) return next();

  // Anything that looks like a file (has an extension) is a static asset.
  if (/\/[^/]*\.[a-z0-9]+$/i.test(url.pathname)) return next();

  url.pathname = '/novaauth/index.html';
  return fetch(new Request(url.toString(), request));
}
