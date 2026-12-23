import { query, withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { formatPaise } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';

const ACCOUNT_JSON = `
  CASE WHEN a.user_id IS NULL THEN NULL ELSE json_build_object(
    'holderName', a.holder_name, 'accountNumber', a.account_number, 'ifsc', a.ifsc,
    'upiId', a.upi_id, 'updatedAt', a.updated_at) END`;

/** Everyone who is owed money, with the account to pay and the earnings it is for. */
export async function listDuePayouts({ page, pageSize }) {
  const [due, summary] = await Promise.all([
    query(
      `SELECT u.id AS "userId", u.full_name AS "fullName", u.phone, u.role, u.status,
              s.kitchen_name AS "kitchenName", d.amount AS "amountPaise",
              d.earning_ids AS "earningIds", ${ACCOUNT_JSON} AS account
       FROM (
         SELECT user_id, sum(net_paise) AS amount, array_agg(id ORDER BY created_at, id) AS earning_ids
         FROM (
           -- One transfer covers at most 1000 earnings, oldest first.
           SELECT *, row_number() OVER (PARTITION BY user_id ORDER BY created_at, id) AS n
           FROM earnings WHERE payout_id IS NULL AND net_paise > 0
         ) numbered WHERE n <= 1000 GROUP BY user_id
       ) d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN seller_profiles s ON s.user_id = u.id
       LEFT JOIN payout_accounts a ON a.user_id = u.id
       ORDER BY d.amount DESC, u.id LIMIT $1 OFFSET $2`,
      [pageSize, (page - 1) * pageSize],
    ),
    query(
      `SELECT count(DISTINCT user_id)::int AS total, COALESCE(sum(net_paise), 0) AS amount
       FROM earnings WHERE payout_id IS NULL AND net_paise > 0`,
    ),
  ]);
  const { total, amount } = summary.rows[0];
  return { due: due.rows, totalDuePaise: amount, page, pageSize, total };
}

/**
 * Records a transfer the admin has already made. Each earning can be paid only once,
 * so sending the same form twice fails the second time.
 */
export const recordPayout = (adminId, input) =>
  withTransaction(async (client) => {
    const { rows: accounts } = await client.query(
      'SELECT holder_name, account_number, ifsc, upi_id FROM payout_accounts WHERE user_id = $1',
      [input.userId],
    );
    const account = accounts[0];
    if (!account) throw notFound('This person has not added payout details.');
    if (!(input.method === 'BANK' ? account.account_number : account.upi_id)) {
      throw conflict(`This person has no ${input.method} details.`, 'PAYOUT_METHOD_MISSING');
    }

    const { rows: earnings } = await client.query(
      `SELECT id, net_paise FROM earnings
       WHERE id = ANY($1) AND user_id = $2 AND payout_id IS NULL ORDER BY id FOR UPDATE`,
      [input.earningIds, input.userId],
    );
    if (earnings.length !== new Set(input.earningIds).size) {
      throw conflict('Some of these earnings are already paid. Reload the list.', 'ALREADY_PAID');
    }
    const owed = earnings.reduce((sum, earning) => sum + earning.net_paise, 0);
    if (owed !== input.amountPaise) {
      throw conflict('The amount does not match these earnings.', 'AMOUNT_MISMATCH');
    }

    const paidTo = {
      holderName: account.holder_name,
      ...(input.method === 'BANK'
        ? { accountNumber: account.account_number, ifsc: account.ifsc }
        : { upiId: account.upi_id }),
    };
    const { rows } = await client.query(
      `INSERT INTO payouts (user_id, amount_paise, method, reference, paid_to, note, paid_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, user_id AS "userId", amount_paise AS "amountPaise", method, reference,
                 paid_to AS "paidTo", note, created_at AS "paidAt"`,
      [input.userId, owed, input.method, input.reference, paidTo, input.note, adminId],
    );
    await client.query('UPDATE earnings SET payout_id = $2 WHERE id = ANY($1)', [
      input.earningIds,
      rows[0].id,
    ]);
    await notify(client, [input.userId], {
      type: 'PAYOUT_SENT',
      title: 'Payout sent',
      body: `${formatPaise(owed)} was sent to your account. Reference: ${input.reference}.`,
    });
    return rows[0];
  });

export async function listAllPayouts({ userId, page, pageSize }) {
  const where = 'WHERE ($1::uuid IS NULL OR p.user_id = $1)';
  const [payouts, count] = await Promise.all([
    query(
      `SELECT p.id, p.user_id AS "userId", u.full_name AS "fullName", u.role,
              p.amount_paise AS "amountPaise", p.method, p.reference, p.paid_to AS "paidTo",
              p.note, b.full_name AS "paidBy", p.created_at AS "paidAt"
       FROM payouts p JOIN users u ON u.id = p.user_id JOIN users b ON b.id = p.paid_by
       ${where} ORDER BY p.created_at DESC, p.id LIMIT $2 OFFSET $3`,
      [userId ?? null, pageSize, (page - 1) * pageSize],
    ),
    query(`SELECT count(*)::int AS total FROM payouts p ${where}`, [userId ?? null]),
  ]);
  return { payouts: payouts.rows, page, pageSize, total: count.rows[0].total };
}
