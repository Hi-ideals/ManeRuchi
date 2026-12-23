import { query, withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';

const MAX_ADDRESSES = 20;

export const toAddress = (row) => ({
  id: row.id,
  label: row.label,
  recipientName: row.recipient_name,
  phone: row.phone,
  line1: row.line1,
  landmark: row.landmark,
  city: row.city,
  pincode: row.pincode,
  isDefault: row.is_default,
});

/** Runs address changes for one user one at a time, which keeps exactly one default. */
const withUserLock = (userId, work) =>
  withTransaction(async (client) => {
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
    return work(client);
  });

const clearDefault = (client, userId) =>
  client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default', [userId]);

export async function listAddresses(userId) {
  const { rows } = await query(
    'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC, id',
    [userId],
  );
  return rows.map(toAddress);
}

export async function getAddress(db, userId, id) {
  const { rows } = await db.query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
    id,
    userId,
  ]);
  if (!rows[0]) throw notFound('Address not found.');
  return toAddress(rows[0]);
}

export const createAddress = (userId, input) =>
  withUserLock(userId, async (client) => {
    const { rows: count } = await client.query(
      'SELECT count(*)::int AS total FROM addresses WHERE user_id = $1',
      [userId],
    );
    if (count[0].total >= MAX_ADDRESSES) {
      throw conflict(`You can save at most ${MAX_ADDRESSES} addresses.`, 'TOO_MANY_ADDRESSES');
    }
    const isDefault = input.isDefault === true || count[0].total === 0;
    if (isDefault) await clearDefault(client, userId);
    const { rows } = await client.query(
      `INSERT INTO addresses
         (user_id, label, recipient_name, phone, line1, landmark, city, pincode, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        userId, input.label, input.recipientName, input.phone, input.line1, input.landmark,
        input.city, input.pincode, isDefault,
      ],
    );
    return toAddress(rows[0]);
  });

export const updateAddress = (userId, id, input) =>
  withUserLock(userId, async (client) => {
    const current = await getAddress(client, userId, id);
    // The default moves by choosing another address, so it cannot simply be switched off.
    const isDefault = current.isDefault || input.isDefault === true;
    if (isDefault && !current.isDefault) await clearDefault(client, userId);
    const { rows } = await client.query(
      `UPDATE addresses SET label = $2, recipient_name = $3, phone = $4, line1 = $5,
         landmark = $6, city = $7, pincode = $8, is_default = $9
       WHERE id = $1 RETURNING *`,
      [
        id, input.label, input.recipientName, input.phone, input.line1, input.landmark,
        input.city, input.pincode, isDefault,
      ],
    );
    return toAddress(rows[0]);
  });

/** Orders keep their own copy, so deleting an address never affects them. */
export const deleteAddress = (userId, id) =>
  withUserLock(userId, async (client) => {
    const { isDefault } = await getAddress(client, userId, id);
    await client.query('DELETE FROM addresses WHERE id = $1', [id]);
    if (!isDefault) return;
    await client.query(
      `UPDATE addresses SET is_default = TRUE WHERE id = (
         SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 1)`,
      [userId],
    );
  });
