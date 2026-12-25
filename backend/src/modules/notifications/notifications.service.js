import { afterCommit, query } from '../../config/db.js';
import { sendToUser } from '../../realtime.js';
import { notFound } from '../../utils/errors.js';
import { pushNotifications } from './push.service.js';

const AS_SELLER = `(SELECT o.seller_id = notifications.user_id FROM orders o
  WHERE o.id = notifications.order_id) AS as_seller`;

const toNotification = (row) => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  orderId: row.order_id,
  listingId: row.listing_id,
  // The same person can buy and sell, so this says which side of the order it is about.
  asSeller: row.as_seller === true,
  isRead: row.read_at !== null,
  createdAt: row.created_at,
});

/**
 * Stores one message for each user inside the caller's transaction and sends it
 * live once that transaction commits.
 */
export async function notify(client, userIds, { type, title, body, orderId = null, listingId = null }) {
  if (!userIds.length) return;
  const { rows } = await client.query(
    `INSERT INTO notifications (user_id, type, title, body, order_id, listing_id)
     SELECT unnest($1::uuid[]), $2, $3, $4, $5, $6 RETURNING *, ${AS_SELLER}`,
    [userIds, type, title, body, orderId, listingId],
  );
  afterCommit(client, () => {
    for (const row of rows) sendToUser(row.user_id, 'notification', toNotification(row));
    pushNotifications(rows).catch((error) => console.error('Phone notifications failed:', error.message));
  });
}

/** One of the user's own notifications, for opening it from a phone alert. */
export async function getNotification(userId, id) {
  const { rows } = await query(
    `SELECT *, ${AS_SELLER} FROM notifications WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  if (!rows[0]) throw notFound('Notification not found.');
  return toNotification(rows[0]);
}

export async function notifyAdmins(client, message) {
  const { rows } = await client.query(
    "SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'",
  );
  await notify(client, rows.map((row) => row.id), message);
}

export async function listNotifications(userId, { unreadOnly, page, pageSize }) {
  const [list, count] = await Promise.all([
    query(
      `SELECT *, ${AS_SELLER} FROM notifications WHERE user_id = $1 AND (NOT $2 OR read_at IS NULL)
       ORDER BY created_at DESC, id LIMIT $3 OFFSET $4`,
      [userId, unreadOnly, pageSize, (page - 1) * pageSize],
    ),
    query(
      `SELECT count(*) AS total, count(*) FILTER (WHERE read_at IS NULL) AS unread
       FROM notifications WHERE user_id = $1`,
      [userId],
    ),
  ]);
  const { total, unread } = count.rows[0];
  return {
    notifications: list.rows.map(toNotification),
    unreadCount: unread,
    page,
    pageSize,
    total: unreadOnly ? unread : total,
  };
}

export async function markRead(userId, id) {
  const { rowCount } = await query(
    'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2',
    [id, userId],
  );
  if (!rowCount) throw notFound('Notification not found.');
}

export const markAllRead = (userId) =>
  query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
