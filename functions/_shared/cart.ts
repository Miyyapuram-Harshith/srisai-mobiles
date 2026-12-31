// Price in-stock cart lines from D1. Quotes never reserve units or coupon uses.
export async function priceCart(env: { DB: D1Database }, cart: unknown) {
  if (!Array.isArray(cart) || !cart.length || cart.length > 25) return null;
  let subtotal = 0;
  const quantities = new Map<string,number>();
  for (const line of cart) {
    if (typeof line?.deviceId !== 'string' || !Number.isSafeInteger(line.quantity) || line.quantity < 1) return null;
    const count = (quantities.get(line.deviceId) || 0) + line.quantity;
    if (count > 100) return null;
    quantities.set(line.deviceId, count);
    const row = await env.DB.prepare(`SELECT 'phone' AS kind,price,discount_price,stock,status FROM products WHERE id=?
      UNION ALL SELECT 'accessory' AS kind,price,discount_price,stock,status FROM accessories WHERE id=? LIMIT 1`)
      .bind(line.deviceId,line.deviceId).first();
    if (!row || row.status !== 'available' || Number(row.stock) < count) return null;
    let price = Number(row.discount_price || row.price);
    if (row.kind === 'phone') {
      const sale = await env.DB.prepare(`SELECT discount_percentage, stock_limit, sold_count FROM flash_sales
        WHERE product_id=? AND enabled=1 AND julianday(start_time)<=julianday('now')
        AND julianday(end_time)>julianday('now') AND (stock_limit=0 OR sold_count<stock_limit)
        ORDER BY created_at DESC LIMIT 1`).bind(line.deviceId).first();
      if (sale && Number(sale.discount_percentage)>0) {
        if (sale.stock_limit && Number(sale.sold_count)+count>Number(sale.stock_limit)) return null;
        price = Math.round(Number(row.price)*(1-Number(sale.discount_percentage)/100));
      }
    }
    if (!(price>0)) return null;
    subtotal += price * line.quantity;
  }
  return subtotal;
}
