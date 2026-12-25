import { query } from '../../config/db.js';

const indiaDay = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date`;
// Earnings are written when an order is completed. Without dates, everything counts.
const IN_RANGE = `($1::date IS NULL OR ${indiaDay('e.created_at')} BETWEEN $1::date AND $2::date)`;
const sumOf = (column, condition) => `COALESCE(sum(e.${column}) FILTER (WHERE ${condition}), 0)::bigint`;
const SELLER = "e.kind = 'SELLER'";
const PARTNER = "e.kind = 'DELIVERY'";

/**
 * Where the money of completed orders went: the platform's commission, what each kitchen earned
 * and what each delivery partner earned, and how much of that is paid out or still to pay.
 * `from` and `to` are India dates, both included; leave both out for all time.
 */
export async function getEarnings({ from = null, to = null } = {}) {
  const range = [from, to];
  const [summary, sellers, partners] = await Promise.all([
    query(
      `SELECT count(DISTINCT e.order_id)::int AS orders,
         ${sumOf('gross_paise', SELLER)} AS "foodSalesPaise",
         ${sumOf('gross_paise', PARTNER)} AS "deliveryChargesPaise",
         ${sumOf('commission_paise', SELLER)} AS "commissionPaise",
         ${sumOf('deduction_paise', 'TRUE')} AS "deductionsPaise",
         ${sumOf('net_paise', SELLER)} AS "sellersEarnedPaise",
         ${sumOf('net_paise', `${SELLER} AND e.payout_id IS NOT NULL`)} AS "sellersPaidPaise",
         ${sumOf('net_paise', PARTNER)} AS "partnersEarnedPaise",
         ${sumOf('net_paise', `${PARTNER} AND e.payout_id IS NOT NULL`)} AS "partnersPaidPaise"
       FROM earnings e WHERE ${IN_RANGE}`,
      range,
    ),
    query(
      `SELECT e.user_id AS id, s.kitchen_name AS "kitchenName", u.full_name AS "fullName",
         u.deleted_at IS NOT NULL AS "isDeleted", count(*)::int AS orders,
         sum(e.gross_paise)::bigint AS "foodSalesPaise", sum(e.commission_paise)::bigint AS "commissionPaise",
         sum(e.deduction_paise)::bigint AS "deductionsPaise", sum(e.net_paise)::bigint AS "earnedPaise",
         ${sumOf('net_paise', 'e.payout_id IS NOT NULL')} AS "paidPaise"
       FROM earnings e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN seller_profiles s ON s.user_id = e.user_id
       WHERE ${SELLER} AND ${IN_RANGE}
       GROUP BY e.user_id, s.kitchen_name, u.full_name, u.deleted_at
       ORDER BY "earnedPaise" DESC, e.user_id`,
      range,
    ),
    query(
      `SELECT e.user_id AS id, u.full_name AS "fullName", u.phone, u.deleted_at IS NOT NULL AS "isDeleted",
         count(*)::int AS deliveries, sum(e.net_paise)::bigint AS "earnedPaise",
         ${sumOf('net_paise', 'e.payout_id IS NOT NULL')} AS "paidPaise"
       FROM earnings e JOIN users u ON u.id = e.user_id
       WHERE ${PARTNER} AND ${IN_RANGE}
       GROUP BY e.user_id, u.full_name, u.phone, u.deleted_at
       ORDER BY "earnedPaise" DESC, e.user_id`,
      range,
    ),
  ]);
  const totals = summary.rows[0];
  const withDue = (row) => ({ ...row, duePaise: row.earnedPaise - row.paidPaise });
  return {
    from,
    to,
    summary: {
      ...totals,
      collectedPaise: totals.foodSalesPaise + totals.deliveryChargesPaise,
      sellersDuePaise: totals.sellersEarnedPaise - totals.sellersPaidPaise,
      partnersDuePaise: totals.partnersEarnedPaise - totals.partnersPaidPaise,
    },
    sellers: sellers.rows.map(withDue),
    partners: partners.rows.map(withDue),
  };
}
