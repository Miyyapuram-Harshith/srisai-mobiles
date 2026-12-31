import { hasCoupon, quoteCoupon, unavailable } from '../../_shared/coupons';
/**
 * /api/orders
 * 
 * GET  - Returns all orders (or user orders if filtered).
 * POST - Creates a new order, and updates product inventory stock & sales.
 */

import { successResponse, errorResponse, handleCors } from '../../_shared/responses';
import { parseJsonFields, buildInsertQuery } from '../../_shared/db';

interface Env {
  DB: D1Database;
}

export const onRequestOptions: PagesFunction<Env> = async () => {
  return handleCors();
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const email = url.searchParams.get('email');
    const phone = url.searchParams.get('phone');
    const status = url.searchParams.get('status');

    let query = 'SELECT * FROM orders';
    const conditions: string[] = [];
    const bindings: any[] = [];

    if (email) {
      conditions.push('(customer_email = ? OR user_id = (SELECT id FROM users WHERE LOWER(email) = LOWER(?)))');
      bindings.push(email.toLowerCase().trim(), email.toLowerCase().trim());
    }
    if (phone) {
      conditions.push('phone = ?');
      bindings.push(phone);
    }
    if (status) {
      conditions.push('status = ?');
      bindings.push(status);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY created_at DESC';

    const stmt = context.env.DB.prepare(query);
    const { results } = await (bindings.length > 0 ? stmt.bind(...bindings) : stmt).all();

    const parsed = (results || []).map((row: any) => parseJsonFields(row, 'orders'));
    return successResponse(parsed);
  } catch (err: any) {
    console.error('GET /api/orders error:', err);
    return errorResponse(err.message || 'Failed to fetch orders', 'DB_ERROR', 500);
  }
};

import { checkPincodeServiceability } from '../../../src/utils/pincodeService';

export const onRequestPost: PagesFunction<Env> = async ({request, env}) => {
  const invalid = () => errorResponse('Invalid order details.', 'INVALID_ORDER', 400);
  const changed = () => errorResponse('Price or stock changed. Refresh your cart.', 'CART_CHANGED', 409);
  const body = await request.json<any>().catch(() => null);
  if (!body || !Array.isArray(body.products) || !body.products.length || body.products.length > 25 ||
      typeof body.id !== 'string' || !/^SSM-ORD-[a-f0-9-]{36}$/.test(body.id) ||
      !['cod', 'store_payment'].includes(body.payment_method) ||
      !['home_delivery', 'store_pickup'].includes(body.delivery_type) ||
      typeof body.address !== 'object' || !body.address ||
      typeof body.customer_name !== 'string' || !body.customer_name.trim() ||
      typeof body.phone !== 'string' || !body.phone.trim()) return invalid();

  try {
    const quantities = new Map<string, number>();
    for (const item of body.products) {
      if (typeof item?.deviceId !== 'string' || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return invalid();
      const qty = (quantities.get(item.deviceId) || 0) + item.quantity;
      if (qty > 100) return invalid();
      quantities.set(item.deviceId, qty);
    }
    const guards: D1PreparedStatement[] = [];
    // SQLite evaluates only the selected CASE branch. Invalid JSON aborts the batch on a stale snapshot.
    const guardSnapshot = (predicate: string, ...args: (number|string)[]) => {
      guards.push(env.DB.prepare(`SELECT CASE WHEN ${predicate} THEN 1 ELSE json('invalid cart') END`).bind(...args));
    };
    const updates: D1PreparedStatement[] = [];
    let subtotal = 0;
    let preorder = false;
    for (const [id, qty] of quantities) {
      const row = await env.DB.prepare(`SELECT 'products' AS kind, * FROM products WHERE id=?`).bind(id).first()
        ?? await env.DB.prepare("SELECT 'accessories' AS kind, * FROM accessories WHERE id=?").bind(id).first();
      if (!row) return changed();
      const table = row.kind === 'products' ? 'products' : 'accessories';
      const stock = Number(row.stock);
      const reserve = table === 'products' && stock === 0 && body.is_preorder === 1;
      if (!reserve && (row.status !== 'available' || stock < qty)) return changed();
      preorder ||= reserve;
      let price = Number(row.discount_price || row.price);
      const sale = table === 'products' && !reserve && await env.DB.prepare(`
        SELECT * FROM flash_sales WHERE product_id=? AND enabled=1
        AND julianday(start_time)<=julianday('now') AND julianday(end_time)>julianday('now')
        AND (stock_limit=0 OR sold_count<stock_limit) ORDER BY created_at DESC LIMIT 1`).bind(id).first();
      if (sale && Number(sale.discount_percentage) > 0) {
        if (sale.stock_limit && Number(sale.sold_count) + qty > Number(sale.stock_limit)) return changed();
        price = Math.round(Number(row.price) * (1 - Number(sale.discount_percentage) / 100));
        guardSnapshot("EXISTS(SELECT 1 FROM flash_sales WHERE id=? AND enabled=1 AND sold_count=? AND discount_percentage=? AND (stock_limit=0 OR sold_count+?<=stock_limit) AND julianday(end_time)>julianday('now'))",
          String(sale.id), Number(sale.sold_count), Number(sale.discount_percentage), qty);
        updates.push(env.DB.prepare('UPDATE flash_sales SET sold_count=sold_count+? WHERE id=?').bind(qty,sale.id));
      }
      if (!(price > 0) || body.products.some((line:any) => line.deviceId === id && line.price !== price)) return changed();
      subtotal += price * qty;
      guardSnapshot(`EXISTS(SELECT 1 FROM ${table} WHERE id=? AND stock=? AND price=? AND COALESCE(discount_price,0)=? AND status=?)`,
        id, stock, Number(row.price), Number(row.discount_price || 0), String(row.status));
      if (!reserve) updates.push(env.DB.prepare(`UPDATE ${table} SET stock=stock-?, sales=COALESCE(sales,0)+?,
        status=CASE WHEN stock=? THEN 'out_of_stock' ELSE status END WHERE id=?`).bind(qty, qty, qty, id));
    }
    const quote = hasCoupon(body.coupon) ? await quoteCoupon(env.DB, body.coupon, subtotal) : null;
    if (hasCoupon(body.coupon) && (!quote || preorder)) return unavailable();
    const discount = quote?.discount ?? 0;
    const delivery = checkPincodeServiceability(String(body.address.pincode), subtotal-discount);
    if (body.delivery_type === 'home_delivery' && !delivery.serviceable) return invalid();
    if (quote?.freeShipping && (body.delivery_type === 'store_pickup' || !delivery.deliveryCharge)) return unavailable();
    const fee = body.delivery_type === 'store_pickup' || quote?.freeShipping ? 0 : delivery.deliveryCharge;
    const total = subtotal - discount + fee;
    if (body.total !== total || !Number.isFinite(total)) return changed();
    const order = {
      id: body.id, customer_name: body.customer_name, phone: body.phone, customer_email: body.customer_email,
      address: body.address, products: body.products, subtotal, discount, delivery_fee: fee,
      gst_amount: Math.round((subtotal-discount)*18/118), total, status: 'pending',
      payment_method: body.payment_method, payment_status: 'pending', delivery_type: body.delivery_type,
      estimated_delivery_date: body.estimated_delivery_date, is_preorder: preorder,
      pickup_date: body.pickup_date, pickup_time: body.pickup_time, pickup_otp: body.pickup_otp,
      created_at: new Date().toISOString(), timeline: body.timeline
    };
    const insert = buildInsertQuery('orders', order);
    if (quote) {
      updates.push(env.DB.prepare('INSERT INTO coupon_redemptions(order_id,code,savings) VALUES(?,?,?)')
        .bind(order.id, quote.code, quote.freeShipping ? delivery.deliveryCharge : discount));
    }
    await env.DB.batch([...guards, env.DB.prepare(insert.sql).bind(...insert.values), ...updates]);
    return successResponse(order, 201);
  } catch (err) {
    if (/coupon unavailable|UNIQUE constraint failed: coupon_redemptions/i.test(String(err))) return unavailable();
    if (/malformed JSON/i.test(String(err))) return changed();
    if (/UNIQUE constraint failed: orders.id/i.test(String(err))) return errorResponse('Order already received. Check My Orders.', 'DUPLICATE', 409);
    return errorResponse('Could not confirm order.', 'DB_ERROR', 500);
  }
};
