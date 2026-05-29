// LOZ Realtors — Static Assets Worker
// Serves the site from Cloudflare Workers + Assets

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Redirect root to index.html
    if (url.pathname === '/') {
      url.pathname = '/index.html';
    }

    // Ensure .html extension for clean URLs without extension
    if (!url.pathname.includes('.') && !url.pathname.endsWith('/')) {
      url.pathname = url.pathname + '.html';
    }

    // Try to serve from assets
    const response = await env.ASSETS.fetch(new Request(url.toString(), request));

    if (response.status === 404) {
      // Serve 404 page or redirect to home
      const homeResponse = await env.ASSETS.fetch(new Request(new URL('/index.html', url).toString()));
      return new Response(homeResponse.body, {
        status: 404,
        headers: homeResponse.headers,
      });
    }

    // Add cache headers for static assets
    const newHeaders = new Headers(response.headers);
    const pathname = url.pathname;

    if (pathname.match(/\.(jpg|jpeg|png|webp|gif|svg|ico)$/i)) {
      newHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (pathname.match(/\.(css|js)$/i)) {
      newHeaders.set('Cache-Control', 'public, max-age=86400');
    } else if (pathname.match(/\.html$/i)) {
      newHeaders.set('Cache-Control', 'public, max-age=3600');
      newHeaders.set('X-Content-Type-Options', 'nosniff');
    } else if (pathname.match(/\.(mp4|webm)$/i)) {
      newHeaders.set('Cache-Control', 'public, max-age=86400');
    }

    // Security headers
    newHeaders.set('X-Frame-Options', 'SAMEORIGIN');
    newHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');

    return new Response(response.body, {
      status: response.status,
      headers: newHeaders,
    });
  },
};
