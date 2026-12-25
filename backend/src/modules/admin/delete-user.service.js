import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { afterCommit, withTransaction } from '../../config/db.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { documentStore, sellerDocumentStore } from '../../utils/document-store.js';
import { formatPaise } from '../../utils/format.js';
import { listingImages } from '../../utils/image-store.js';
import { revokeAllSessions } from '../auth/auth.service.js';
import { releaseUnpaidOrder } from '../orders/order-status.js';

const IN_PROGRESS = "('PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')";
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Work that must be finished first: food on its way, or money still to be paid to them. */
async function checkNothingOpen(client, userId) {
  const { rows } = await client.query(
    `SELECT
       (SELECT count(*) FROM orders WHERE (customer_id = $1 OR seller_id = $1) AND status IN ${IN_PROGRESS})::int AS orders,
       (SELECT count(*) FROM deliveries WHERE partner_id = $1 AND status IN ('ACCEPTED', 'PICKED_UP'))::int AS deliveries,
       (SELECT COALESCE(sum(net_paise), 0) FROM earnings WHERE user_id = $1 AND payout_id IS NULL)::int AS owed`,
    [userId],
  );
  const { orders, deliveries, owed } = rows[0];
  if (orders) {
    throw conflict(`They have ${plural(orders, 'order')} in progress. Finish or cancel them first.`, 'USER_HAS_ACTIVE_ORDERS');
  }
  if (deliveries) {
    throw conflict(`They have ${plural(deliveries, 'delivery')} to finish. Give it to someone else first.`, 'USER_HAS_ACTIVE_DELIVERIES');
  }
  if (owed > 0) {
    throw conflict(`They are still owed ${formatPaise(owed)}. Pay them first, or the money cannot reach them.`, 'USER_IS_OWED_MONEY');
  }
}

/**
 * Removes every personal detail but keeps the account row, because orders, payments, earnings
 * and complaints point to it and must stay whole. Nobody can log in to it again.
 */
async function erase(client, userId) {
  // A password nobody knows, and an email and phone nobody has, so the person can sign up afresh.
  const lockedOut = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
  await client.query(
    `UPDATE users SET full_name = 'Deleted user', email = 'deleted-' || id || '@deleted.invalid',
       phone = 'deleted-' || id, password_hash = $2, status = 'BLOCKED', deleted_at = now(),
       failed_logins = 0, locked_until = NULL, updated_at = now()
     WHERE id = $1`,
    [userId, lockedOut],
  );
  for (const sql of [
    'DELETE FROM addresses WHERE user_id = $1',
    'DELETE FROM payout_accounts WHERE user_id = $1',
    'DELETE FROM notifications WHERE user_id = $1',
    'DELETE FROM push_subscriptions WHERE user_id = $1',
    // Sent emails hold their address and their orders.
    'DELETE FROM emails WHERE user_id = $1 OR order_id IN (SELECT id FROM orders WHERE customer_id = $1 OR seller_id = $1)',
    'DELETE FROM password_resets WHERE user_id = $1',
    'DELETE FROM food_requests WHERE customer_id = $1',
    'DELETE FROM reviews WHERE customer_id = $1 OR seller_id = $1',
    'DELETE FROM partner_documents WHERE partner_id = $1',
    'DELETE FROM seller_documents WHERE user_id = $1',
    "UPDATE bulk_requests SET note = '' WHERE customer_id = $1",
    'UPDATE seller_applications SET address = NULL, date_of_birth = NULL, aadhaar_last4 = NULL WHERE user_id = $1',
    // Food nobody ordered goes. Food with orders stays for them, without its photos and words.
    'DELETE FROM listings l WHERE seller_id = $1 AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.listing_id = l.id)',
    'DELETE FROM listing_images WHERE listing_id IN (SELECT id FROM listings WHERE seller_id = $1)',
    `UPDATE listings SET status = 'REMOVED', description = '', removal_reason = 'The account was deleted.'
     WHERE seller_id = $1`,
    `UPDATE seller_profiles SET kitchen_name = 'Deleted kitchen', description = '', pickup_address = 'Removed',
       updated_at = now()
     WHERE user_id = $1`,
    `UPDATE delivery_partners SET is_online = FALSE, address = NULL, date_of_birth = NULL,
       licence_number = NULL, aadhaar_last4 = NULL
     WHERE user_id = $1`,
    // The address copied into their past orders. The area stays, for the reports.
    `UPDATE orders SET delivery_address = jsonb_build_object('recipientName', 'Deleted user', 'phone', '',
       'line1', 'Removed', 'landmark', NULL, 'city', delivery_address->>'city', 'pincode', delivery_address->>'pincode')
     WHERE customer_id = $1 AND delivery_address IS NOT NULL`,
  ]) {
    await client.query(sql, [userId]);
  }
}

/**
 * Deletes a customer, seller or delivery partner. Someone with no order or money history is
 * removed from the database completely. Someone with history has their personal details erased
 * instead, so that orders, payments and payouts stay correct. Their files go either way.
 * Returns `{ kind: 'DELETED' | 'ERASED' }`.
 */
export const deleteUser = (adminId, userId) =>
  withTransaction(async (client) => {
    if (adminId === userId) throw forbidden('You cannot delete your own account.');
    const { rows } = await client.query('SELECT role, deleted_at FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!rows[0]) throw notFound('Account not found.');
    if (rows[0].role === 'ADMIN') throw forbidden('Admin accounts cannot be deleted here.');
    if (rows[0].deleted_at) throw conflict('This account was already deleted.', 'ALREADY_DELETED');
    await checkNothingOpen(client, userId);

    // Orders still waiting for payment are given up, and their portions go back on sale.
    const { rows: unpaid } = await client.query(
      `SELECT * FROM orders WHERE (customer_id = $1 OR seller_id = $1) AND status = 'PENDING_PAYMENT'
       ORDER BY id FOR UPDATE`,
      [userId],
    );
    for (const order of unpaid) await releaseUnpaidOrder(client, order, 'CANCELLED', adminId);
    // Bulk requests still open are given up, and offers made for them are taken off.
    await client.query(
      `UPDATE listings SET status = 'CLOSED' WHERE id IN (SELECT offer_listing_id FROM bulk_requests
         WHERE (customer_id = $1 OR seller_id = $1) AND status = 'ACCEPTED')`,
      [userId],
    );
    await client.query(
      "UPDATE bulk_requests SET status = 'CANCELLED' WHERE (customer_id = $1 OR seller_id = $1) AND status IN ('PENDING', 'ACCEPTED')",
      [userId],
    );

    const [{ rows: images }, { rows: documents }] = await Promise.all([
      client.query('SELECT i.file_key FROM listing_images i JOIN listings l ON l.id = i.listing_id WHERE l.seller_id = $1', [userId]),
      client.query(
        `SELECT file_key, 'partner' AS store FROM partner_documents WHERE partner_id = $1
         UNION ALL SELECT file_key, 'seller' FROM seller_documents WHERE user_id = $1`,
        [userId],
      ),
    ]);
    await revokeAllSessions(client, userId);
    await client.query('DELETE FROM emails WHERE user_id = $1 OR order_id IN (SELECT id FROM orders WHERE customer_id = $1 OR seller_id = $1)', [userId]);

    let kind = 'DELETED';
    await client.query('SAVEPOINT full_delete');
    try {
      await client.query('DELETE FROM listings WHERE seller_id = $1', [userId]);
      await client.query('DELETE FROM users WHERE id = $1', [userId]);
      await client.query('RELEASE SAVEPOINT full_delete');
    } catch (error) {
      // 23503: other records still point to them, so they are erased instead.
      if (error.code !== '23503') throw error;
      await client.query('ROLLBACK TO SAVEPOINT full_delete');
      await erase(client, userId);
      kind = 'ERASED';
    }

    afterCommit(client, () => {
      listingImages.remove(images.map((image) => image.file_key));
      for (const { file_key: key, store } of documents) (store === 'seller' ? sellerDocumentStore : documentStore).remove(key);
    });
    return { kind };
  });
