import { query, withTransaction } from '../../config/db.js';
import { AppError, conflict, forbidden, notFound } from '../../utils/errors.js';
import { sellerDocumentStore } from '../../utils/document-store.js';
import { notify, notifyAdmins } from '../notifications/notifications.service.js';
import { SELLER_DOCUMENTS } from './seller-application.schemas.js';

/** Not started or not sent yet, waiting for the admin, approved, or not approved and open to fixing. */
export const sellerStatus = (row) => {
  if (!row) return 'NOT_SUBMITTED';
  return row.approval_status === 'PENDING' && !row.submitted_at ? 'NOT_SUBMITTED' : row.approval_status;
};

async function readApplication(db, userId) {
  const [{ rows }, { rows: documents }] = await Promise.all([
    db.query('SELECT * FROM seller_applications WHERE user_id = $1', [userId]),
    db.query('SELECT kind, created_at FROM seller_documents WHERE user_id = $1', [userId]),
  ]);
  const row = rows[0];
  return {
    status: sellerStatus(row),
    rejectionReason: row?.rejection_reason ?? null,
    submittedAt: row?.submitted_at ?? null,
    details: {
      address: row?.address ?? null,
      dateOfBirth: row?.date_of_birth ?? null,
      aadhaarLast4: row?.aadhaar_last4 ?? null,
    },
    documents: Object.fromEntries(documents.map((doc) => [doc.kind, { uploadedAt: doc.created_at }])),
    requiredDocuments: SELLER_DOCUMENTS,
  };
}

export const getSellerApplication = (userId) => readApplication({ query }, userId);

/** The form exists from the first save, and can change until it is sent, and again after a "no". */
async function lockEditable(client, userId) {
  await client.query('INSERT INTO seller_applications (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  const { rows } = await client.query('SELECT * FROM seller_applications WHERE user_id = $1 FOR UPDATE', [userId]);
  const status = sellerStatus(rows[0]);
  if (status === 'PENDING') throw conflict('Your form is with the admin now. Please wait for the answer.', 'APPLICATION_SENT');
  if (status === 'APPROVED') throw conflict('You are already approved to sell.', 'ALREADY_APPROVED');
  return rows[0];
}

export const saveSellerDetails = (userId, details) =>
  withTransaction(async (client) => {
    await lockEditable(client, userId);
    await client.query(
      'UPDATE seller_applications SET address = $2, date_of_birth = $3, aadhaar_last4 = $4 WHERE user_id = $1',
      [userId, details.address, details.dateOfBirth, details.aadhaarLast4],
    );
    return readApplication(client, userId);
  });

/** Saves or replaces one photo. The old file is deleted only once the new one is in place. */
export async function saveSellerDocument(userId, kind, buffer) {
  const key = await sellerDocumentStore.save(buffer);
  let saved;
  try {
    saved = await withTransaction(async (client) => {
      await lockEditable(client, userId);
      const { rows } = await client.query(
        'SELECT file_key FROM seller_documents WHERE user_id = $1 AND kind = $2 FOR UPDATE',
        [userId, kind],
      );
      await client.query(
        `INSERT INTO seller_documents (user_id, kind, file_key) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, kind) DO UPDATE SET file_key = EXCLUDED.file_key, created_at = now()`,
        [userId, kind, key],
      );
      return { oldKey: rows[0]?.file_key, application: await readApplication(client, userId) };
    });
  } catch (error) {
    await sellerDocumentStore.remove(key);
    throw error;
  }
  if (saved.oldKey) await sellerDocumentStore.remove(saved.oldKey);
  return saved.application;
}

export async function readSellerDocument(userId, kind) {
  const { rows } = await query('SELECT file_key FROM seller_documents WHERE user_id = $1 AND kind = $2', [userId, kind]);
  if (!rows[0]) throw notFound('This document was not uploaded.');
  return sellerDocumentStore.read(rows[0].file_key);
}

/** Sends the form to the admins. Every detail and both photos must be there. */
export const submitSellerApplication = (userId) =>
  withTransaction(async (client) => {
    const row = await lockEditable(client, userId);
    const missing = [];
    if (!row.address || !row.date_of_birth || !row.aadhaar_last4) missing.push('DETAILS');
    const { rows: documents } = await client.query('SELECT kind FROM seller_documents WHERE user_id = $1', [userId]);
    const uploaded = new Set(documents.map((doc) => doc.kind));
    missing.push(...SELLER_DOCUMENTS.filter((kind) => !uploaded.has(kind)));
    if (missing.length) {
      throw new AppError(400, 'APPLICATION_INCOMPLETE', 'Fill in your details and add both photos first.', missing);
    }
    await client.query(
      `UPDATE seller_applications SET approval_status = 'PENDING', submitted_at = now(), rejection_reason = NULL,
         reviewed_by = NULL, reviewed_at = NULL
       WHERE user_id = $1`,
      [userId],
    );
    const { rows: users } = await client.query('SELECT full_name FROM users WHERE id = $1', [userId]);
    await notifyAdmins(client, {
      type: 'SELLER_APPLIED',
      title: 'Seller to approve',
      body: `${users[0].full_name} wants to sell food and sent their approval form.`,
    });
    return readApplication(client, userId);
  });

/** Approves or refuses a sent form. A refused one comes back once it is fixed and sent again. */
export const reviewSeller = (adminId, userId, { decision, reason }) =>
  withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE seller_applications
       SET approval_status = $2, rejection_reason = $3, reviewed_by = $4, reviewed_at = now()
       WHERE user_id = $1 AND approval_status = 'PENDING' AND submitted_at IS NOT NULL
       RETURNING user_id`,
      [userId, decision, reason ?? null, adminId],
    );
    if (!rows[0]) {
      const { rows: current } = await client.query('SELECT * FROM seller_applications WHERE user_id = $1', [userId]);
      const status = sellerStatus(current[0]);
      if (status === 'APPROVED') throw conflict('This seller is already approved.', 'ALREADY_APPROVED');
      if (status === 'REJECTED') throw conflict('This form was already answered. They can fix it and send it again.', 'ALREADY_REVIEWED');
      throw conflict('They have not sent the seller form yet.', 'APPLICATION_NOT_SENT');
    }
    const approved = decision === 'APPROVED';
    await notify(client, [userId], {
      type: `SELLER_${decision}`,
      title: approved ? 'You can start selling 🎉' : 'Seller form not approved',
      body: approved ? 'Open your kitchen and put your first food on sale.' : reason,
    });
    return readApplication(client, userId);
  });

/** Use on everything that sells: only approved sellers may open a kitchen and sell food. */
export async function requireApprovedSeller(req, res, next) {
  const { rows } = await query('SELECT approval_status FROM seller_applications WHERE user_id = $1', [req.user.id]);
  if (rows[0]?.approval_status !== 'APPROVED') {
    throw forbidden('Your seller form must be approved by the admin before you can sell.', 'SELLER_NOT_APPROVED');
  }
  next();
}
