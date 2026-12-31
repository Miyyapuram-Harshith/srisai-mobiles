import {errorResponse} from './responses';

type Limit = { limit(options:{key:string}): Promise<{success:boolean}> };
export interface GuardEnv {
  STORE_LIMIT?: Limit;
  CHECKOUT_LIMIT?: Limit;
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
}

export async function guard(request:Request, env:GuardEnv) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (path === '/api/payments/webhook') return;
  const checkout = request.method === 'POST' && ['/api/orders','/api/payments/create'].includes(path);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const quote = path === '/api/coupons/quote';
  const limit = checkout || quote ? env.CHECKOUT_LIMIT : env.STORE_LIMIT;
  if (quote && !limit) return errorResponse('Coupon checks unavailable.', 'UNAVAILABLE', 503);
  if (limit && !(await limit.limit({key:quote ? 'coupon:' + ip : ip})).success) {
    return errorResponse('Too many requests. Try again in a minute.', 'RATE_LIMIT', 429);
  }
  if (!checkout || (!env.TURNSTILE_SITE_KEY && !env.TURNSTILE_SECRET)) return;
  const token = request.headers.get('X-Turnstile-Token');
  const invalid = () => errorResponse('Please repeat the checkout verification.', 'CHALLENGE', 403);
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) return invalid();
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST', signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
  });
  if (!result.ok) return invalid();
  const check = await result.json<{success:boolean;hostname:string;action:string}>();
  if (!check.success || check.hostname !== url.hostname || check.action !== 'checkout') return invalid();
}
