/**
 * Global Middleware for Cloudflare Pages Functions
 * Enforces security headers, CORS protection, and payload guardrails across all API routes.
 * SEO-friendly: API routes return noindex; HTML responses remain indexable.
 */

import { guard, type GuardEnv } from './_shared/guard';
import { errorResponse } from './_shared/responses';

export const onRequest: PagesFunction<GuardEnv> = async (context) => {
  const url = new URL(context.request.url);
  const origin = context.request.headers.get('origin');
  if (url.pathname.startsWith('/api/') && origin && origin !== url.origin &&
      !['GET', 'HEAD'].includes(context.request.method)) {
    return new Response('Cross-origin requests are disabled', { status: 403 });
  }
  if (context.request.method === 'OPTIONS') return new Response(null, {status: 204});

  // 2. Request payload guardrails (Reject body > 15MB)
  const contentLength = context.request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > 15 * 1024 * 1024) {
    return new Response(
      JSON.stringify({ success: false, error: { message: 'Payload exceeds 15MB limit', code: 'PAYLOAD_TOO_LARGE' } }),
      {
        status: 413,
        headers: {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex',
        },
      }
    );
  }

  // 3. Process downstream API handler or static asset request
  const api = url.pathname.startsWith('/api/');
  const route = url.pathname.split('/')[2];
  let response: Response;
  try {
    const rejected = api && await guard(context.request, context.env || {});
    response = rejected || await context.next();
  } catch {
    response = errorResponse('Service unavailable', 'UNAVAILABLE', 503);
  }
  if (response.status >= 500) {
    console.error(JSON.stringify({ route: api ? route : 'asset', method: context.request.method,
      status: response.status, ray: context.request.headers.get('cf-ray') }));
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  // 4. Prevent SPA HTML fallback from masquerading as a missing CSS/JS chunk
  if (url.pathname.startsWith('/assets/') && response.status === 200 && contentType.includes('text/html')) {
    return new Response('Requested asset version is no longer available. Please reload.', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // 5. Attach strict security & caching headers
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');

  // Never cache HTML shell so new deployments always reference current CSS/JS hashes
  if (contentType.includes('text/html')) {
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  }

  // 6. Block search engines from indexing API routes
  if (url.pathname.startsWith('/api/')) {
    headers.delete('Access-Control-Allow-Origin');
    if (!url.pathname.startsWith('/api/storage/')) headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
