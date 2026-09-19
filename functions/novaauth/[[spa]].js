// Cloudflare Pages Function: SPA fallback for /novaauth/*.
// Serves /novaauth/index.html for route-like paths while letting real
// static assets (app.js, style.css, images, ...) and the more specific
// /novaauth/loader/* proxy pass through untouched.

export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  if (url.pathname.startsWith('/novaauth/loader/')) return next();

  // Anything that looks like a file (has an extension) is a static asset.
  if (/\/[^/]*\.[a-z0-9]+$/i.test(url.pathname)) return next();

  try {
    // Plain same-origin GET for the static entry file: no inbound-request
    // cloning, so there is nothing in the construction that can throw.
    // /novaauth/index.html carries an extension, so the subrequest is
    // served as a static asset and cannot loop back into this route.
    return await fetch(new URL('/novaauth/index.html', url));
  } catch {
    // Last resort: never surface a Worker exception (1101) to the browser.
    // Deep link is lost, but the app itself still loads.
    return Response.redirect(new URL('/novaauth/', url).toString(), 302);
  }
}
