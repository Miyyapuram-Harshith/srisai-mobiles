import type { Coupon, CouponQuote } from '../../src/coupons';
import { errorResponse } from './responses';

export function normalizeCode(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const code = raw.trim();
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,31}$/.test(code) ? code.toUpperCase() : null;
}

export const unavailable = () => errorResponse(
  'Coupon unavailable for this cart. Check the code, minimum spend and offer dates.', 'COUPON_UNAVAILABLE', 409);

export async function quoteCoupon(db: D1Database, raw: unknown, subtotal: number): Promise<CouponQuote | null> {
  const code = normalizeCode(raw);
  if (!code || !Number.isFinite(subtotal) || subtotal < 1) return null;
  const offer = await db.prepare(`SELECT kind,value,cap FROM coupons
    WHERE code=? AND enabled=1 AND minimum<=? AND starts_at<=unixepoch() AND expires_at>unixepoch()
    AND (SELECT COUNT(*) FROM coupon_redemptions WHERE code=coupons.code)<max_uses`)
    .bind(code, subtotal).first<Pick<Coupon,'kind'|'value'|'cap'>>();
  if (!offer) return null;
  const freeShipping = offer.kind === 'shipping';
  const discount = offer.kind === 'percent'
    ? Math.min(Math.round(subtotal * offer.value / 100), offer.cap || Infinity)
    : offer.value;
  if (!freeShipping && (discount < 1 || subtotal - discount < 1)) return null;
  return { code, subtotal, discount, freeShipping };
}

export const hasCoupon = (raw: unknown) => raw !== undefined && raw !== null && raw !== '';
