import { priceCart } from '../../_shared/cart';
import { normalizeCode, quoteCoupon, unavailable } from '../../_shared/coupons';
import { successResponse } from '../../_shared/responses';

export const onRequestPost: PagesFunction<{ DB: D1Database }> = async ({ request, env }) => {
  const text = await request.text();
  if (text.length > 16000) return unavailable();
  let input;
  try { input = JSON.parse(text); } catch { return unavailable(); }
  if (!normalizeCode(input?.code)) return unavailable();
  const subtotal = await priceCart(env, input.cart);
  const quote = subtotal && await quoteCoupon(env.DB, input.code, subtotal);
  return quote ? successResponse(quote) : unavailable();
};
