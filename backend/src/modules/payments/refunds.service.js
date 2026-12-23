import { query, withTransaction } from '../../config/db.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { createRefund, fetchRefund, listRefunds } from './razorpay.js';

const STATUS = { processed: 'PROCESSED', failed: 'FAILED' };

/**
 * Records that `payment.amount_paise` must be refunded, in the same transaction as the
 * reason for it. A payment can have only one refund. Call `sendRefund` after the commit; the background job retries it.
 */
export async function queueRefund(client, payment, reason, createdBy = null) {
  const { rows } = await client.query(
    `INSERT INTO refunds (payment_id, amount_paise, reason, created_by)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [payment.id, payment.amount_paise, reason, createdBy],
  );
  return rows[0].id;
}

/** Finds a refund whose earlier request reached Razorpay but whose answer was lost. */
async function findSentRefund(refund) {
  const sent = await listRefunds(refund.razorpay_payment_id);
  return sent.find((item) => item.notes?.refund_id === refund.id && item.status !== 'failed');
}

/**
 * Sends a queued refund, or checks on one already sent. Safe to repeat.
 * Gateway failures are stored on the refund and tried again later, not thrown.
 */
export const sendRefund = (id) =>
  withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT r.*, p.razorpay_payment_id FROM refunds r JOIN payments p ON p.id = r.payment_id
       WHERE r.id = $1 AND r.status IN ('QUEUED', 'PENDING')
       FOR UPDATE OF r SKIP LOCKED`,
      [id],
    );
    const refund = rows[0];
    if (!refund) return;

    let remote;
    let failure = null;
    try {
      remote = refund.razorpay_refund_id
        ? await fetchRefund(refund.razorpay_refund_id)
        : (await findSentRefund(refund)) ??
          (await createRefund(refund.razorpay_payment_id, {
            amountPaise: refund.amount_paise,
            refundId: refund.id,
          }));
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      failure = error.reason ?? error.message;
    }

    // Wait longer after each check: 1, 2, 4 ... minutes, up to 6 hours.
    await client.query(
      `UPDATE refunds SET status = $2, razorpay_refund_id = $3, last_error = $4,
         attempts = attempts + 1, updated_at = now(),
         next_check_at = now() + make_interval(mins => least(360, 2 ^ least(attempts, 9))::int)
       WHERE id = $1`,
      [
        id,
        remote ? STATUS[remote.status] ?? 'PENDING' : refund.status,
        remote?.id ?? refund.razorpay_refund_id,
        failure,
      ],
    );
  });

export async function processDueRefunds() {
  const { rows } = await query(
    `SELECT id FROM refunds WHERE status IN ('QUEUED', 'PENDING') AND next_check_at <= now()
     ORDER BY next_check_at LIMIT 50`,
  );
  for (const { id } of rows) await sendRefund(id);
}

export async function refreshRefund(razorpayRefundId) {
  const { rows } = await query('SELECT id FROM refunds WHERE razorpay_refund_id = $1', [
    razorpayRefundId,
  ]);
  if (rows[0]) await sendRefund(rows[0].id);
}

export async function listRefundsForAdmin({ status, page, pageSize }) {
  const where = 'WHERE ($1::refund_status IS NULL OR r.status = $1)';
  const [refunds, count] = await Promise.all([
    query(
      `SELECT r.id, 'MR' || o.order_number AS "orderNumber", o.id AS "orderId",
              c.full_name AS "customerName", p.razorpay_payment_id AS "razorpayPaymentId",
              r.razorpay_refund_id AS "razorpayRefundId", r.amount_paise AS "amountPaise",
              r.reason, r.status, r.attempts, r.last_error AS "lastError",
              r.created_at AS "createdAt"
       FROM refunds r
       JOIN payments p ON p.id = r.payment_id
       JOIN orders o ON o.id = p.order_id
       JOIN users c ON c.id = o.customer_id
       ${where} ORDER BY r.created_at DESC, r.id LIMIT $2 OFFSET $3`,
      [status ?? null, pageSize, (page - 1) * pageSize],
    ),
    query(`SELECT count(*)::int AS total FROM refunds r ${where}`, [status ?? null]),
  ]);
  return { refunds: refunds.rows, page, pageSize, total: count.rows[0].total };
}

/** Sends a refund again that Razorpay reported as failed, or one waiting for its next try. */
export async function retryRefund(id) {
  const { rows } = await query(
    `UPDATE refunds SET
       razorpay_refund_id = CASE WHEN status = 'FAILED' THEN NULL ELSE razorpay_refund_id END,
       status = 'QUEUED'
     WHERE id = $1 AND status IN ('FAILED', 'QUEUED') RETURNING id`,
    [id],
  );
  if (!rows[0]) {
    const { rowCount } = await query('SELECT 1 FROM refunds WHERE id = $1', [id]);
    if (!rowCount) throw notFound('Refund not found.');
    throw conflict('This refund does not need a retry.', 'REFUND_NOT_RETRYABLE');
  }
  await sendRefund(id);
  const { rows: refunds } = await query(
    'SELECT id, status, last_error AS "lastError" FROM refunds WHERE id = $1',
    [id],
  );
  return refunds[0];
}
