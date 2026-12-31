import { createRemoteJWKSet, jwtVerify } from 'jose';
import { normalizeCode } from '../../_shared/coupons';
import { errorResponse, successResponse } from '../../_shared/responses';

interface Env {
  DB: D1Database;
  COUPON_ACCESS_ISSUER?: string;
  COUPON_ACCESS_AUD?: string;
  COUPON_SUPERADMIN_EMAIL?: string;
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;
let cachedIssuer = '';

// The store's simulated account and role selector never authorize this endpoint.
async function verifiedOwner(request: Request, env: Env) {
  const issuer = env.COUPON_ACCESS_ISSUER;
  const audience = env.COUPON_ACCESS_AUD;
  const owner = env.COUPON_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!issuer || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      !audience?.trim() || !owner || !token || token.length > 16384) return null;
  try {
    if (!keys || issuer !== cachedIssuer) {
      keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
      cachedIssuer = issuer;
    }
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['sub','exp','iat','email'],
    });
    return payload.type === 'app' && typeof payload.sub === 'string' && payload.sub &&
      typeof payload.email === 'string' && payload.email.toLowerCase() === owner ? owner : null;
  } catch {
    return null;
  }
}

const integer = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max;

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const denied = () => errorResponse('Verified super admin access required.', 'FORBIDDEN', 403);
  if (request.method !== 'GET' && request.method !== 'POST') return errorResponse('Method unavailable.', 'METHOD', 405);
  if (request.method === 'POST' && (request.headers.get('Origin') !== url.origin ||
      request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')) return denied();
  const owner = await verifiedOwner(request, env);
  if (!owner) return denied();
  const db = env.DB;
  if (request.method === 'GET') {
    if (url.searchParams.has('verify')) return new Response('Verified. Return to Coupons and select Retry.');
    const { results } = await db.prepare(`SELECT code,kind,value,minimum,cap,max_uses,starts_at,expires_at,enabled,revision,
      (SELECT COUNT(*) FROM coupon_redemptions WHERE code=coupons.code) AS used
      FROM coupons ORDER BY starts_at DESC, code`).all();
    return successResponse(results);
  }

  const invalid = () => errorResponse('Check the coupon code, amounts, limit and expiry.', 'INVALID', 400);
  const text = await request.text();
  if (text.length > 2048) return invalid();
  let data;
  try { data = JSON.parse(text); } catch { return invalid(); }
  const code = normalizeCode(data?.code);
  if (!code) return invalid();
  if (data.action === 'setEnabled') {
    if (typeof data.enabled !== 'boolean' || !integer(data.revision, 1, Number.MAX_SAFE_INTEGER)) return invalid();
    const result = await db.prepare(`UPDATE coupons SET enabled=?,updated_by=?,revision=revision+1
      WHERE code=? AND revision=? AND enabled<>? AND expires_at>unixepoch()`)
      .bind(Number(data.enabled), owner, code, data.revision, Number(data.enabled)).run();
    return result.meta.changes ? successResponse({code}) :
      errorResponse('Offer changed or expired. Refresh to check its status.', 'STALE', 409);
  }

  const { kind, value, minimum, cap, max_uses, expires_at } = data;
  const now = Math.floor(Date.now() / 1000);
  if (data.action !== 'create' || !integer(minimum,0,10000000) || !integer(max_uses,1,100000) ||
      !integer(expires_at,now+1,now+366*86400) ||
      !(kind === 'percent' && integer(value,1,99) && integer(cap,0,1000000) ||
        kind === 'fixed' && integer(value,1,1000000) && cap === 0 ||
        kind === 'shipping' && value === 0 && cap === 0)) return invalid();

  const result = await db.prepare(`INSERT INTO coupons(code,kind,value,minimum,cap,max_uses,expires_at,updated_by)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(code) DO NOTHING`)
    .bind(code,kind,value,minimum,cap,max_uses,expires_at,owner).run();
  return result.meta.changes ? successResponse({code},201) :
    errorResponse('That code was already issued. Choose a new code.', 'DUPLICATE', 409);
};
