import { query, withTransaction } from '../../config/db.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { documentStore } from '../../utils/document-store.js';
import { notifyAdmins } from '../notifications/notifications.service.js';

/** Not sent yet, waiting for the admin, approved, or not approved and open to fixing. */
export const applicationStatus = (row) =>
  row.approval_status === 'PENDING' && !row.submitted_at ? 'NOT_SUBMITTED' : row.approval_status;

/** Which documents a form needs: only the Aadhaar front, and no driving licence for a cyclist. */
export const requiredDocuments = (vehicleType) =>
  ['PHOTO', 'AADHAAR_FRONT', ...(vehicleType === 'BICYCLE' ? [] : ['LICENCE'])];

async function readApplication(db, partnerId) {
  const [{ rows }, { rows: documents }] = await Promise.all([
    db.query('SELECT * FROM delivery_partners WHERE user_id = $1', [partnerId]),
    db.query('SELECT kind, created_at FROM partner_documents WHERE partner_id = $1', [partnerId]),
  ]);
  if (!rows[0]) throw notFound('Delivery partner not found.');
  const row = rows[0];
  return {
    status: applicationStatus(row),
    rejectionReason: row.rejection_reason,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    details: {
      address: row.address,
      dateOfBirth: row.date_of_birth,
      vehicleType: row.vehicle_type,
      vehicleNumber: row.vehicle_number,
      licenceNumber: row.licence_number,
      aadhaarLast4: row.aadhaar_last4,
      pincode: row.pincode,
    },
    documents: Object.fromEntries(documents.map((doc) => [doc.kind, { uploadedAt: doc.created_at }])),
    requiredDocuments: requiredDocuments(row.vehicle_type),
  };
}

/** The partner's own form. Admins read it through `getApplicationForAdmin`. */
export const getApplication = (partnerId) => readApplication({ query }, partnerId);
export const getApplicationForAdmin = (partnerId) => readApplication({ query }, partnerId);

/** The form can change until it is sent, and again after it was not approved. */
async function lockEditable(client, partnerId) {
  const { rows } = await client.query('SELECT * FROM delivery_partners WHERE user_id = $1 FOR UPDATE', [partnerId]);
  if (!rows[0]) throw notFound('Delivery partner not found.');
  const status = applicationStatus(rows[0]);
  if (status === 'PENDING') throw conflict('Your form is with the admin now. Please wait for the answer.', 'APPLICATION_SENT');
  if (status === 'APPROVED') throw conflict('You are already approved.', 'ALREADY_APPROVED');
  return rows[0];
}

export const saveDetails = (partnerId, details) =>
  withTransaction(async (client) => {
    await lockEditable(client, partnerId);
    const cyclist = details.vehicleType === 'BICYCLE';
    await client.query(
      `UPDATE delivery_partners SET address = $2, date_of_birth = $3, vehicle_type = $4, vehicle_number = $5,
         licence_number = $6, aadhaar_last4 = $7, pincode = $8
       WHERE user_id = $1`,
      [
        partnerId, details.address, details.dateOfBirth, details.vehicleType,
        cyclist ? null : details.vehicleNumber, cyclist ? null : details.licenceNumber,
        details.aadhaarLast4, details.pincode,
      ],
    );
    return readApplication(client, partnerId);
  });

/** Saves or replaces one document. The file is written first, and removed again if saving fails. */
export async function saveDocument(partnerId, kind, buffer) {
  const key = await documentStore.save(buffer);
  let saved;
  try {
    saved = await withTransaction(async (client) => {
      await lockEditable(client, partnerId);
      const { rows } = await client.query(
        'SELECT file_key FROM partner_documents WHERE partner_id = $1 AND kind = $2 FOR UPDATE',
        [partnerId, kind],
      );
      await client.query(
        `INSERT INTO partner_documents (partner_id, kind, file_key) VALUES ($1, $2, $3)
         ON CONFLICT (partner_id, kind) DO UPDATE SET file_key = EXCLUDED.file_key, created_at = now()`,
        [partnerId, kind, key],
      );
      return { oldKey: rows[0]?.file_key, application: await readApplication(client, partnerId) };
    });
  } catch (error) {
    await documentStore.remove(key);
    throw error;
  }
  // Only once the new file is in place: an old copy of an identity card is not kept.
  if (saved.oldKey) await documentStore.remove(saved.oldKey);
  return saved.application;
}

export async function readDocument(partnerId, kind) {
  const { rows } = await query(
    'SELECT file_key FROM partner_documents WHERE partner_id = $1 AND kind = $2',
    [partnerId, kind],
  );
  if (!rows[0]) throw notFound('This document was not uploaded.');
  return documentStore.read(rows[0].file_key);
}

/** Sends the form to the admins. Every detail and every needed document must be there. */
export const submitApplication = (partnerId) =>
  withTransaction(async (client) => {
    const row = await lockEditable(client, partnerId);
    const missing = [];
    if (!row.address || !row.date_of_birth || !row.vehicle_type || !row.aadhaar_last4 || !row.pincode) missing.push('DETAILS');
    const { rows: documents } = await client.query('SELECT kind FROM partner_documents WHERE partner_id = $1', [partnerId]);
    const uploaded = new Set(documents.map((doc) => doc.kind));
    missing.push(...requiredDocuments(row.vehicle_type).filter((kind) => !uploaded.has(kind)));
    if (missing.length) {
      throw new AppError(400, 'APPLICATION_INCOMPLETE', 'Fill in your details and add every document first.', missing);
    }
    await client.query(
      `UPDATE delivery_partners SET approval_status = 'PENDING', submitted_at = now(), rejection_reason = NULL,
         reviewed_by = NULL, reviewed_at = NULL
       WHERE user_id = $1`,
      [partnerId],
    );
    const { rows: users } = await client.query('SELECT full_name FROM users WHERE id = $1', [partnerId]);
    await notifyAdmins(client, {
      type: 'PARTNER_APPLIED',
      title: 'Delivery partner to approve',
      body: `${users[0].full_name} sent their approval form.`,
    });
    return readApplication(client, partnerId);
  });
