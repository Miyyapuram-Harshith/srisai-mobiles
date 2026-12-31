import { checkPincodeServiceability } from '../../../src/utils/pincodeService';
import { errorResponse, successResponse } from '../../_shared/responses';

interface Env {
  DB: D1Database;
  CASHFREE_MODE: string;
  CASHFREE_APP_ID: string;
  CASHFREE_SECRET_KEY: string;
  CASHFREE_TEST_ENABLED: string;
}

async function signed(request: Request, raw: string, secret: string) {
  const time = request.headers.get('x-webhook-timestamp');
  const signature = request.headers.get('x-webhook-signature');
  if (!time || !signature || !/^\d{13}$/.test(time) || Math.abs(Date.now()-Number(time)) > 300_000) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    {name:'HMAC', hash:'SHA-256'}, false, ['verify']);
  try {
    return await crypto.subtle.verify('HMAC', key,
      Uint8Array.from(atob(signature), c => c.charCodeAt(0)), encoder.encode(time + raw));
  } catch { return false; }
}

export const onRequestPost: PagesFunction<Env> = async ({env, request, params}) => {
  if (env.CASHFREE_MODE !== 'sandbox' || env.CASHFREE_TEST_ENABLED !== 'true' ||
      !env.CASHFREE_APP_ID || !env.CASHFREE_SECRET_KEY) {
    return errorResponse('Cashfree sandbox is disabled. Choose an offline method.', 'DISABLED', 503);
  }
  const action = params.action;
  const invalid = () => errorResponse('Invalid checkout request', 'INVALID', 400);
  const raw = await request.text();
  if (raw.length > 16000) return invalid();
  if (action === 'webhook') {
    if (!await signed(request, raw, env.CASHFREE_SECRET_KEY)) return errorResponse('Invalid signature','INVALID',401);
  } else if (request.headers.get('origin') !== new URL(request.url).origin) return invalid();
  let input;
  try { input = JSON.parse(raw); } catch { return invalid(); }
  if (action === 'webhook' && input?.type !== 'PAYMENT_SUCCESS_WEBHOOK') return successResponse(null);
  const id = action === 'webhook' ? input?.data?.order?.order_id : input?.id;
  if (typeof id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)) return invalid();
  const headers = {
    'x-client-id': env.CASHFREE_APP_ID, 'x-client-secret': env.CASHFREE_SECRET_KEY,
    'x-api-version':'2025-01-01', 'Content-Type':'application/json'
  };
  const endpoint = 'https://sandbox.cashfree.com/pg/orders';
  try {
    if (action === 'create') {
      if (!Array.isArray(input.cart) || !input.cart.length || input.cart.length > 25) return invalid();
      let subtotal = 0;
      const quantities = new Map<string,number>();
      for (const line of input.cart) {
        if (typeof line?.deviceId !== 'string' || !Number.isSafeInteger(line.quantity) || line.quantity < 1) return invalid();
        const count = (quantities.get(line.deviceId) || 0) + line.quantity;
        quantities.set(line.deviceId, count);
        const row = await env.DB.prepare(`SELECT 'phone' AS kind,price,discount_price,stock,status FROM products WHERE id=?
          UNION ALL SELECT 'accessory' AS kind,price,discount_price,stock,status FROM accessories WHERE id=? LIMIT 1`)
          .bind(line.deviceId,line.deviceId).first();
        if (!row || row.status !== 'available' || Number(row.stock) < count) return invalid();
        let price = Number(row.discount_price || row.price);
        if (row.kind === 'phone') {
          const sale = await env.DB.prepare(`SELECT discount_percentage, stock_limit, sold_count FROM flash_sales
            WHERE product_id=? AND enabled=1 AND julianday(start_time)<=julianday('now')
            AND julianday(end_time)>julianday('now') AND (stock_limit=0 OR sold_count<stock_limit)
            ORDER BY created_at DESC LIMIT 1`).bind(line.deviceId).first();
          if (sale && Number(sale.discount_percentage)>0) {
            if (sale.stock_limit && Number(sale.sold_count)+count>Number(sale.stock_limit)) return invalid();
            price = Math.round(Number(row.price)*(1-Number(sale.discount_percentage)/100));
          }
        }
        if (!(price>0)) return invalid();
        subtotal += price * line.quantity;
      }
      const discount = Math.round(subtotal * (input.coupon === 'SAI10' ? .1 : input.coupon === 'NEW5' ? .05 : 0));
      const delivery = checkPincodeServiceability(String(input.pin), subtotal-discount);
      if (!input.pickup && !delivery.serviceable) return invalid();
      const paise = Math.round((subtotal-discount+(input.pickup || input.coupon === 'FREESHIP' ? 0 : delivery.deliveryCharge))*100);
      if (!Number.isSafeInteger(paise) || paise < 100 || paise !== input.paise) {
        return errorResponse('Cart price changed or offer unsupported. Refresh before paying.', 'PRICE',409);
      }
      // No real customer information or fulfilment in sandbox.
      const body = JSON.stringify({order_id:id, order_amount:paise/100, order_currency:'INR',
        customer_details:{customer_id:'sandbox_'+id, customer_phone:'9999999999'}});
      await env.DB.prepare('INSERT OR IGNORE INTO cashfree_sandbox(id,paise,request_body) VALUES(?,?,?)')
        .bind(id,paise,raw).run();
      const match = await env.DB.prepare('SELECT id FROM cashfree_sandbox WHERE id=? AND request_body=? AND paid_at IS NULL').bind(id,raw).first();
      if (!match) return errorResponse('Checkout already used','CONFLICT',409);
      const result = await fetch(endpoint,{method:'POST',headers:{...headers,'x-idempotency-key':id},body,redirect:'error'});
      const data = await result.json() as any;
      if (!result.ok || data.order_id !== id || !data.payment_session_id) throw Error();
      return successResponse({session:data.payment_session_id});
    }
    if (action !== 'verify' && action !== 'webhook') return invalid();
    const record = await env.DB.prepare('SELECT paise,paid_at FROM cashfree_sandbox WHERE id=?').bind(id).first();
    if (!record) return invalid();
    if (record.paid_at) return successResponse({paid:true});
    const result = await fetch(endpoint+'/'+id,{headers,redirect:'error'});
    const data = await result.json() as any;
    if (!result.ok || data.order_id !== id || data.order_currency !== 'INR' ||
        Math.round(Number(data.order_amount)*100) !== record.paise) throw Error();
    const paid = data.order_status === 'PAID';
    if (paid) await env.DB.prepare('UPDATE cashfree_sandbox SET paid_at=CURRENT_TIMESTAMP WHERE id=? AND paid_at IS NULL').bind(id).run();
    return successResponse({paid});
  } catch {
    return errorResponse('Unable to confirm Cashfree sandbox payment','PAYMENT_ERROR',502);
  }
};
