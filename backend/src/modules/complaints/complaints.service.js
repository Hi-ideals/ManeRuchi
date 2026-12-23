import { query, withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { listQuery } from '../../utils/list-query.js';
import { notify, notifyAdmins } from '../notifications/notifications.service.js';

const FIELDS = `
  c.id, c.order_id AS "orderId", 'MR' || o.order_number AS "orderNumber", o.title, c.status,
  u.full_name AS "raisedBy",
  CASE WHEN c.raised_by = o.customer_id THEN 'CUSTOMER'
       WHEN c.raised_by = o.seller_id THEN 'SELLER' ELSE 'DELIVERY' END AS "raisedAs",
  c.created_at AS "createdAt", c.resolved_at AS "resolvedAt"`;
const SOURCE = 'complaints c JOIN orders o ON o.id = c.order_id JOIN users u ON u.id = c.raised_by';

const addMessage = (client, complaintId, authorId, body) =>
  client.query(
    'INSERT INTO complaint_messages (complaint_id, author_id, body) VALUES ($1, $2, $3)',
    [complaintId, authorId, body],
  );

export async function listComplaints({ userId, status, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: FIELDS,
    from: SOURCE,
    filters: [
      [userId, (p) => `c.raised_by = ${p}`],
      [status, (p) => `c.status = ${p}`],
    ],
    orderBy: 'c.created_at DESC, c.id',
    page,
    pageSize,
  });
  return { complaints: rows, ...paging };
}

/** Leave `userId` out for the admin, who may see every complaint. */
export async function getComplaint(id, userId = null) {
  const { rows } = await query(
    `SELECT ${FIELDS} FROM ${SOURCE}
     WHERE c.id = $1 AND ($2::uuid IS NULL OR c.raised_by = $2)`,
    [id, userId],
  );
  if (!rows[0]) throw notFound('Complaint not found.');
  const { rows: messages } = await query(
    `SELECT m.id, m.body, u.role = 'ADMIN' AS "fromAdmin", m.created_at AS "createdAt"
     FROM complaint_messages m JOIN users u ON u.id = m.author_id
     WHERE m.complaint_id = $1 ORDER BY m.created_at, m.id`,
    [id],
  );
  return { ...rows[0], messages };
}

/** Anyone involved in a paid order can complain about it. */
export async function raiseComplaint(userId, { orderId, message }) {
  const id = await withTransaction(async (client) => {
    const { rows: orders } = await client.query(
      `SELECT o.order_number FROM orders o LEFT JOIN deliveries d ON d.order_id = o.id
       WHERE o.id = $1 AND o.paid_at IS NOT NULL AND $2 IN (o.customer_id, o.seller_id, d.partner_id)`,
      [orderId, userId],
    );
    if (!orders[0]) throw notFound('Order not found.');
    const { rows } = await client.query(
      'INSERT INTO complaints (order_id, raised_by) VALUES ($1, $2) RETURNING id',
      [orderId, userId],
    );
    await addMessage(client, rows[0].id, userId, message);
    await notifyAdmins(client, {
      type: 'COMPLAINT_OPENED',
      title: 'New complaint',
      body: `About order MR${orders[0].order_number}.`,
      orderId,
    });
    return rows[0].id;
  });
  return getComplaint(id, userId);
}

async function lockOpenComplaint(client, id, userId = null) {
  const { rows } = await client.query(
    `SELECT * FROM complaints WHERE id = $1 AND ($2::uuid IS NULL OR raised_by = $2) FOR UPDATE`,
    [id, userId],
  );
  if (!rows[0]) throw notFound('Complaint not found.');
  if (rows[0].status !== 'OPEN') {
    throw conflict('This complaint is already resolved.', 'COMPLAINT_RESOLVED');
  }
  return rows[0];
}

export async function replyAsUser(userId, id, body) {
  await withTransaction(async (client) => {
    const complaint = await lockOpenComplaint(client, id, userId);
    await addMessage(client, id, userId, body);
    await notifyAdmins(client, {
      type: 'COMPLAINT_REPLY',
      title: 'New reply to a complaint',
      body: body.slice(0, 120),
      orderId: complaint.order_id,
    });
  });
  return getComplaint(id, userId);
}

export async function answerAsAdmin(adminId, id, body, { resolve = false } = {}) {
  await withTransaction(async (client) => {
    const complaint = await lockOpenComplaint(client, id);
    await addMessage(client, id, adminId, body);
    if (resolve) {
      await client.query(
        `UPDATE complaints SET status = 'RESOLVED', resolved_by = $2, resolved_at = now()
         WHERE id = $1`,
        [id, adminId],
      );
    }
    await notify(client, [complaint.raised_by], {
      type: resolve ? 'COMPLAINT_RESOLVED' : 'COMPLAINT_REPLY',
      title: resolve ? 'Your complaint was resolved' : 'Reply to your complaint',
      body: body.slice(0, 120),
      orderId: complaint.order_id,
    });
  });
  return getComplaint(id);
}
