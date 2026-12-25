import { query } from '../../config/db.js';

// A sale is an order that was paid and not cancelled, counted on its payment date in India.
const IS_SALE = "o.paid_at IS NOT NULL AND o.status <> 'CANCELLED'";
const indiaDay = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date`;
const TOTALS = `
  count(*) AS orders,
  COALESCE(sum(o.total_paise), 0) AS "salesPaise",
  COALESCE(sum(o.quantity * o.unit_price_paise), 0) AS "foodPaise",
  COALESCE(sum(o.delivery_charge_paise), 0) AS "deliveryPaise",
  COALESCE(sum(o.commission_paise), 0) AS "commissionPaise"`;

export async function getDashboard() {
  const [counts, allTime, today] = await Promise.all([
    query(`SELECT
      (SELECT count(*) FROM users WHERE role = 'USER') AS users,
      (SELECT count(*) FROM seller_profiles) AS sellers,
      (SELECT count(*) FROM delivery_partners WHERE approval_status = 'APPROVED') AS partners,
      (SELECT count(*) FROM delivery_partners WHERE is_online) AS "partnersOnline",
      (SELECT count(*) FROM listings WHERE status = 'PUBLISHED' AND order_deadline > now()
      ) AS "openListings",
      (SELECT count(*) FROM orders
       WHERE status IN ('PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')) AS "activeOrders"`),
    query(`SELECT ${TOTALS} FROM orders o WHERE ${IS_SALE}`),
    query(`SELECT ${TOTALS} FROM orders o
           WHERE ${IS_SALE} AND ${indiaDay('o.paid_at')} = ${indiaDay('now()')}`),
  ]);
  const { rows: attention } = await query(`SELECT
    (SELECT count(*) FROM delivery_partners WHERE approval_status = 'PENDING' AND submitted_at IS NOT NULL) AS "partnersToApprove",
    (SELECT count(*) FROM seller_applications WHERE approval_status = 'PENDING' AND submitted_at IS NOT NULL) AS "sellersToApprove",
    (SELECT count(*) FROM deliveries WHERE status = 'OPEN') AS "ordersWithoutPartner",
    (SELECT count(*) FROM orders WHERE delivery_date < ${indiaDay('now()')}
       AND status IN ('PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')) AS "overdueOrders",
    (SELECT count(*) FROM complaints WHERE status = 'OPEN') AS "openComplaints",
    (SELECT count(*) FROM refunds WHERE status = 'FAILED'
       OR (status = 'QUEUED' AND attempts > 0)) AS "refundsWithProblems",
    (SELECT COALESCE(sum(net_paise), 0) FROM earnings WHERE payout_id IS NULL) AS "payoutsDuePaise"`);
  return {
    counts: counts.rows[0],
    allTime: allTime.rows[0],
    today: today.rows[0],
    attention: attention[0],
  };
}

/** Totals, daily figures and best sellers between two dates, both included. */
export async function getReport({ from, to }) {
  const inRange = `${indiaDay('o.paid_at')} BETWEEN $1::date AND $2::date`;
  const sales = `FROM orders o WHERE ${IS_SALE} AND ${inRange}`;
  const range = [from, to];
  const [summary, extra, daily, topSellers, topFood] = await Promise.all([
    query(`SELECT ${TOTALS} ${sales}`, range),
    query(
      `SELECT
         (SELECT count(*) FROM orders o WHERE o.status = 'CANCELLED' AND ${inRange}
         ) AS "cancelledOrders",
         (SELECT COALESCE(sum(amount_paise), 0) FROM refunds
          WHERE status <> 'FAILED' AND ${indiaDay('created_at')} BETWEEN $1::date AND $2::date
         ) AS "refundedPaise"`,
      range,
    ),
    query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS date, count(o.id) AS orders,
              COALESCE(sum(o.total_paise), 0) AS "salesPaise",
              COALESCE(sum(o.commission_paise), 0) AS "commissionPaise"
       FROM generate_series($1::date, $2::date, interval '1 day') AS day
       LEFT JOIN orders o ON ${IS_SALE} AND ${indiaDay('o.paid_at')} = day::date
       GROUP BY day ORDER BY day`,
      range,
    ),
    query(
      `SELECT o.seller_id AS "sellerId", s.kitchen_name AS "kitchenName", count(*) AS orders,
              sum(o.quantity * o.unit_price_paise) AS "foodPaise"
       FROM orders o JOIN seller_profiles s ON s.user_id = o.seller_id
       WHERE ${IS_SALE} AND ${inRange}
       GROUP BY o.seller_id, s.kitchen_name ORDER BY "foodPaise" DESC, o.seller_id LIMIT 10`,
      range,
    ),
    query(
      `SELECT o.title, sum(o.quantity) AS portions,
              sum(o.quantity * o.unit_price_paise) AS "foodPaise"
       ${sales} GROUP BY o.title ORDER BY portions DESC, o.title LIMIT 10`,
      range,
    ),
  ]);
  return {
    from,
    to,
    summary: { ...summary.rows[0], ...extra.rows[0] },
    daily: daily.rows,
    topSellers: topSellers.rows,
    topFood: topFood.rows,
  };
}
