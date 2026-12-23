import { query } from '../../config/db.js';
import { verifyPassword } from '../auth/auth.service.js';

const EARNING_FIELDS = `
  e.id, 'MR' || o.order_number AS "orderNumber", o.title, e.gross_paise AS "grossPaise",
  e.commission_paise AS "commissionPaise", e.deduction_paise AS "deductionPaise",
  e.net_paise AS "netPaise",
  e.payout_id IS NOT NULL AS "isPaid", e.created_at AS "createdAt"`;

/**
 * Records what a delivered order earned: the food total less commission for the
 * seller, and the whole delivery charge for the delivery partner, if there was one.
 * Must run in the transaction that marks the order as delivered.
 */
export async function recordEarnings(client, order, partnerId = null) {
  await client.query(
    `INSERT INTO earnings (order_id, user_id, kind, gross_paise, commission_paise)
     VALUES ($1, $2, 'SELLER', $3, $4)`,
    [order.id, order.seller_id, order.quantity * order.unit_price_paise, order.commission_paise],
  );
  if (!partnerId) return;
  await client.query(
    `INSERT INTO earnings (order_id, user_id, kind, gross_paise, commission_paise)
     VALUES ($1, $2, 'DELIVERY', $3, 0)`,
    [order.id, partnerId, order.delivery_charge_paise],
  );
}

/** The owner sees only the last digits, so an open session does not expose the account. */
const toOwnAccount = (row) => ({
  holderName: row.holder_name,
  accountNumber: row.account_number && `XXXX${row.account_number.slice(-4)}`,
  ifsc: row.ifsc,
  upiId: row.upi_id,
  updatedAt: row.updated_at,
});

export async function getAccount(userId) {
  const { rows } = await query('SELECT * FROM payout_accounts WHERE user_id = $1', [userId]);
  return rows[0] ? toOwnAccount(rows[0]) : null;
}

/** Needs the password again, because this decides where the money goes. */
export async function saveAccount(userId, input) {
  await verifyPassword(userId, input.currentPassword);
  const { rows } = await query(
    `INSERT INTO payout_accounts (user_id, holder_name, account_number, ifsc, upi_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET
       holder_name = EXCLUDED.holder_name, account_number = EXCLUDED.account_number,
       ifsc = EXCLUDED.ifsc, upi_id = EXCLUDED.upi_id, updated_at = now()
     RETURNING *`,
    [
      userId, input.holderName, input.accountNumber ?? null, input.ifsc ?? null,
      input.upiId ?? null,
    ],
  );
  return toOwnAccount(rows[0]);
}

export async function listEarnings(userId, { page, pageSize }) {
  const [earnings, summary] = await Promise.all([
    query(
      `SELECT ${EARNING_FIELDS} FROM earnings e JOIN orders o ON o.id = e.order_id
       WHERE e.user_id = $1 ORDER BY e.created_at DESC, e.id LIMIT $2 OFFSET $3`,
      [userId, pageSize, (page - 1) * pageSize],
    ),
    query(
      `SELECT count(*)::int AS total,
              COALESCE(sum(net_paise) FILTER (WHERE payout_id IS NULL), 0) AS due,
              COALESCE(sum(net_paise) FILTER (WHERE payout_id IS NOT NULL), 0) AS paid
       FROM earnings WHERE user_id = $1`,
      [userId],
    ),
  ]);
  const { total, due, paid } = summary.rows[0];
  return { duePaise: due, paidPaise: paid, earnings: earnings.rows, page, pageSize, total };
}

export async function listPayouts(userId, { page, pageSize }) {
  const [payouts, count] = await Promise.all([
    query(
      `SELECT id, amount_paise AS "amountPaise", method, reference, note, created_at AS "paidAt"
       FROM payouts WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT $2 OFFSET $3`,
      [userId, pageSize, (page - 1) * pageSize],
    ),
    query('SELECT count(*)::int AS total FROM payouts WHERE user_id = $1', [userId]),
  ]);
  return { payouts: payouts.rows, page, pageSize, total: count.rows[0].total };
}
