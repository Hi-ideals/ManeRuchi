import { withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { formatDate } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';
import { announceClosed, broadcastRequest, finishDelivery, lockDelivery } from './dispatch.service.js';

const logEvent = (client, orderId, partnerId, event, adminId, note) =>
  client.query(
    `INSERT INTO delivery_events (order_id, partner_id, event, changed_by, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [orderId, partnerId, event, adminId, note],
  );

async function removePartner(client, order, delivery, adminId, reason) {
  await logEvent(client, order.id, delivery.partner_id, 'REMOVED', adminId, reason);
  await notify(client, [delivery.partner_id], {
    type: 'DELIVERY_REMOVED',
    title: 'Delivery taken off your list',
    body: `${order.title} × ${order.quantity} was given to someone else by the admin.`,
    orderId: order.id,
  });
}

/** Gives a delivery to a chosen partner, replacing the current one if there is one. */
export const assignPartner = (adminId, orderId, { partnerId, reason }) =>
  withTransaction(async (client) => {
    const { order, delivery } = await lockDelivery(client, orderId);
    if (!['OPEN', 'ACCEPTED', 'PICKED_UP'].includes(delivery.status)) {
      throw conflict('This delivery is already finished.', 'DELIVERY_FINISHED');
    }
    if (delivery.partner_id === partnerId) {
      throw conflict('This partner already has the delivery.', 'ALREADY_ASSIGNED');
    }
    const { rows } = await client.query(
      `SELECT u.full_name FROM delivery_partners p JOIN users u ON u.id = p.user_id
       WHERE p.user_id = $1 AND p.approval_status = 'APPROVED' AND u.status = 'ACTIVE'`,
      [partnerId],
    );
    if (!rows[0]) throw notFound('No approved, active delivery partner with this id.');

    if (delivery.partner_id) await removePartner(client, order, delivery, adminId, reason);
    // Food that is already on the road stays PICKED_UP. The partners hand it over.
    await client.query(
      `UPDATE deliveries SET partner_id = $2, accepted_at = now(), wrong_codes = 0,
         status = CASE WHEN status = 'OPEN' THEN 'ACCEPTED' ELSE status END
       WHERE order_id = $1`,
      [orderId, partnerId],
    );
    await logEvent(client, orderId, partnerId, 'ASSIGNED', adminId, reason);
    await notify(client, [partnerId], {
      type: 'DELIVERY_ASSIGNED',
      title: 'A delivery was assigned to you',
      body: `${order.title} × ${order.quantity}, for ${formatDate(order.delivery_date)}.`,
      orderId,
    });
    await notify(client, [order.customer_id, order.seller_id], {
      type: 'DELIVERY_ACCEPTED',
      title: 'Delivery partner assigned',
      body: `${rows[0].full_name} will deliver ${order.title} × ${order.quantity}.`,
      orderId,
    });
    announceClosed(client, orderId);
  });

/** Takes the partner off and offers the delivery to everyone in the area again. */
export const reopenDelivery = (adminId, orderId, reason) =>
  withTransaction(async (client) => {
    const { order, delivery } = await lockDelivery(client, orderId);
    if (delivery.status !== 'ACCEPTED') {
      throw conflict('Only an accepted delivery can be offered again.', 'DELIVERY_NOT_ACCEPTED');
    }
    await removePartner(client, order, delivery, adminId, reason);
    await client.query(
      `UPDATE deliveries SET partner_id = NULL, status = 'OPEN', accepted_at = NULL
       WHERE order_id = $1`,
      [orderId],
    );
    await broadcastRequest(client, order, delivery.partner_id);
  });

/** For when the customer cannot give the code, for example after too many wrong tries. */
export const completeByAdmin = (adminId, orderId, note) =>
  withTransaction(async (client) => {
    const { order, delivery } = await lockDelivery(client, orderId);
    await finishDelivery(client, order, delivery.partner_id, adminId);
    await client.query('UPDATE deliveries SET completed_note = $2 WHERE order_id = $1', [
      orderId,
      note,
    ]);
  });
