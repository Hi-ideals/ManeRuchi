import { withTransaction } from '../../config/db.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { revokeAllSessions } from '../auth/auth.service.js';
import { notify } from '../notifications/notifications.service.js';

async function saveReview(client, adminId, partnerId, { decision, reason }) {
  const { rows } = await client.query(
    `UPDATE delivery_partners
     SET approval_status = $2, rejection_reason = $3, reviewed_by = $4, reviewed_at = now()
     WHERE user_id = $1 AND approval_status = 'PENDING' AND submitted_at IS NOT NULL
     RETURNING user_id AS id, approval_status AS "approvalStatus",
               rejection_reason AS "rejectionReason"`,
    [partnerId, decision, reason ?? null, adminId],
  );
  if (rows[0]) {
    const approved = decision === 'APPROVED';
    await notify(client, [partnerId], {
      type: `PARTNER_${decision}`,
      title: approved ? 'You are approved' : 'Application not approved',
      body: approved ? 'Go online to start receiving delivery requests.' : reason,
    });
    return rows[0];
  }

  const { rows: partners } = await client.query(
    'SELECT approval_status, submitted_at FROM delivery_partners WHERE user_id = $1',
    [partnerId],
  );
  const partner = partners[0];
  if (!partner) throw notFound('Delivery partner not found.');
  if (partner.approval_status === 'APPROVED') throw conflict('This delivery partner is already approved.', 'ALREADY_APPROVED');
  if (partner.approval_status === 'REJECTED') {
    throw conflict('This form was already answered. They can fix it and send it again.', 'ALREADY_REVIEWED');
  }
  throw conflict('They have not sent the approval form yet.', 'APPLICATION_NOT_SENT');
}

/** Approves or rejects an applicant. An approved partner is stopped by blocking the account. */
export const reviewPartner = (adminId, partnerId, review) =>
  withTransaction((client) => saveReview(client, adminId, partnerId, review));

export const setAccountStatus = (userId, status) =>
  withTransaction(async (client) => {
    const { rows } = await client.query('SELECT role, status FROM users WHERE id = $1 FOR UPDATE', [
      userId,
    ]);
    if (!rows[0]) throw notFound('Account not found.');
    if (rows[0].role === 'ADMIN') throw forbidden('Admin accounts cannot be blocked here.');

    await client.query('UPDATE users SET status = $2, updated_at = now() WHERE id = $1', [
      userId,
      status,
    ]);
    if (status === 'BLOCKED') {
      await revokeAllSessions(client, userId);
      // Signed out everywhere, so their phones stop getting alerts too.
      await client.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
      await client.query('UPDATE delivery_partners SET is_online = FALSE WHERE user_id = $1', [
        userId,
      ]);
    }
    return { id: userId, status };
  });
