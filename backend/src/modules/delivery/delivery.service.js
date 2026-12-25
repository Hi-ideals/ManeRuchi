import { query } from '../../config/db.js';
import { applicationStatus } from './application.service.js';

const toPartner = (row) => ({
  vehicleType: row.vehicle_type,
  vehicleNumber: row.vehicle_number,
  pincode: row.pincode,
  approvalStatus: row.approval_status,
  applicationStatus: applicationStatus(row),
  rejectionReason: row.rejection_reason,
  isOnline: row.is_online,
});

export async function getPartner(userId) {
  const { rows } = await query('SELECT * FROM delivery_partners WHERE user_id = $1', [userId]);
  return toPartner(rows[0]);
}

/** Going offline stops new requests. Deliveries already accepted must still be completed. */
export async function setAvailability(userId, isOnline) {
  const { rows } = await query(
    'UPDATE delivery_partners SET is_online = $2 WHERE user_id = $1 RETURNING *',
    [userId, isOnline],
  );
  return toPartner(rows[0]);
}

export async function setArea(userId, pincode) {
  const { rows } = await query(
    'UPDATE delivery_partners SET pincode = $2 WHERE user_id = $1 RETURNING *',
    [userId, pincode],
  );
  return toPartner(rows[0]);
}
