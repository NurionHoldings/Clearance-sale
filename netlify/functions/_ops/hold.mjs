export const HOLD_MINUTES = 30;
export const HOLD_INTERVAL_SQL = "now() + interval '30 minutes'";

export async function expireCatalogHolds(c) {
  const rows = (await c.query(`SELECT id, listing_id, qty FROM catalog_orders
    WHERE status='awaiting_payment' AND expires_at <= now()`)).rows;
  for (const o of rows) {
    await c.query('UPDATE catalog_stock SET qty_reserved = GREATEST(0, qty_reserved - $2) WHERE listing_id=$1', [o.listing_id, o.qty]);
    await c.query("UPDATE catalog_orders SET status='cancelled' WHERE id=$1 AND status='awaiting_payment'", [o.id]);
    await c.query("UPDATE catalog_deliveries SET status='cancelled' WHERE order_id=$1", [o.id]);
  }
  return rows.length;
}

export async function expireAmartHolds(c) {
  const rows = (await c.query(`SELECT id FROM amart_orders
    WHERE status='awaiting_payment' AND expires_at <= now()`)).rows;
  for (const o of rows) {
    const lines = (await c.query('SELECT product_id, qty FROM amart_order_lines WHERE order_id=$1', [o.id])).rows;
    for (const line of lines) {
      await c.query('UPDATE amart_products SET qty_reserved = GREATEST(0, qty_reserved - $2), updated_at=now() WHERE id=$1', [line.product_id, line.qty]);
    }
    await c.query("UPDATE amart_orders SET status='cancelled' WHERE id=$1 AND status='awaiting_payment'", [o.id]);
    await c.query("UPDATE amart_deliveries SET status='cancelled' WHERE order_id=$1", [o.id]);
  }
  return rows.length;
}

export async function expireSpecialtyHolds(c) {
  const rows = (await c.query(`SELECT id, product_id, qty FROM specialty_orders
    WHERE status='awaiting_payment' AND expires_at <= now()`)).rows;
  for (const o of rows) {
    await c.query('UPDATE specialty_products SET qty_reserved = GREATEST(0, qty_reserved - $2) WHERE id=$1', [o.product_id, o.qty]);
    await c.query("UPDATE specialty_orders SET status='cancelled' WHERE id=$1 AND status='awaiting_payment'", [o.id]);
    await c.query("UPDATE specialty_deliveries SET status='cancelled' WHERE order_id=$1", [o.id]);
  }
  return rows.length;
}

export async function expireAcademyHolds(c) {
  const rows = (await c.query(`SELECT id, course_id FROM academy_enrollments
    WHERE status='awaiting_payment' AND expires_at <= now()`)).rows;
  for (const o of rows) {
    await c.query('UPDATE academy_courses SET seats_reserved = GREATEST(0, seats_reserved - 1) WHERE id=$1', [o.course_id]);
    await c.query("UPDATE academy_enrollments SET status='cancelled' WHERE id=$1 AND status='awaiting_payment'", [o.id]);
  }
  return rows.length;
}
