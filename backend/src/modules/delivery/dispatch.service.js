import { randomInt } from 'node:crypto';
import { afterCommit, query, withTransaction } from '../../config/db.js';
import { sendToPartners } from '../../realtime.js';
import { hhmm, indiaDate } from '../../utils/dates.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { formatDate, formatPaise, formatWhen } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';
import { changeStatus } from '../orders/order-status.js';
import { recordEarnings } from '../payouts/payouts.service.js';

const MAX_WRONG_CODES = 5;

/** Expects the aliases `p` (delivery_partners) and `s` (seller_profiles). */
const SAME_AREA = `(
  NOT (SELECT same_pin_area_only FROM platform_settings)
  OR left(p.pincode, 3) = left(s.pincode, 3))`;

const DELIVERY_SELECT = `
  SELECT o.*, d.status AS delivery_status, d.accepted_at, d.picked_up_at, d.delivered_at,
         s.kitchen_name, s.pickup_address, s.city AS pickup_city, s.pincode AS pickup_pincode,
         u.phone AS seller_phone
  FROM deliveries d
  JOIN orders o ON o.id = d.order_id
  JOIN seller_profiles s ON s.user_id = o.seller_id
  JOIN users u ON u.id = o.seller_id`;

/** Enough to decide on a request: areas, but no exact address or phone number. */
const toRequest = (row) => ({
  orderId: row.id,
  orderNumber: `MR${row.order_number}`,
  title: row.title,
  quantity: row.quantity,
  earningPaise: row.delivery_charge_paise,
  preparationDate: row.preparation_date,
  deliveryDate: row.delivery_date,
  deliveryTime: hhmm(row.delivery_time),
  pickup: { kitchenName: row.kitchen_name, city: row.pickup_city, pincode: row.pickup_pincode },
  drop: { city: row.delivery_address.city, pincode: row.delivery_address.pincode },
});

/** Addresses and phones are shown only while the partner is responsible for the order. */
function toDelivery(row) {
  const request = toRequest(row);
  const delivery = {
    ...request,
    status: row.delivery_status,
    orderStatus: row.status,
    acceptedAt: row.accepted_at,
    pickedUpAt: row.picked_up_at,
    deliveredAt: row.delivered_at,
  };
  if (!['ACCEPTED', 'PICKED_UP'].includes(row.delivery_status)) return delivery;
  return {
    ...delivery,
    pickup: { ...request.pickup, address: row.pickup_address, phone: row.seller_phone },
    drop: row.delivery_address,
  };
}

/** Tells every online partner in the area, except one who was just taken off the order. */
export async function broadcastRequest(client, order, exceptPartnerId = null) {
  const { rows } = await client.query(
    `SELECT p.user_id FROM delivery_partners p
     JOIN users u ON u.id = p.user_id
     JOIN seller_profiles s ON s.user_id = $1
     WHERE p.is_online AND p.approval_status = 'APPROVED' AND u.status = 'ACTIVE' AND ${SAME_AREA}
       AND p.user_id IS DISTINCT FROM $2::uuid`,
    [order.seller_id, exceptPartnerId],
  );
  await notify(client, rows.map((row) => row.user_id), {
    type: 'DELIVERY_REQUEST',
    title: 'New delivery request',
    body: `${order.title} × ${order.quantity} on ${formatWhen(order.delivery_date, order.delivery_time)}. ` +
      `You earn ${formatPaise(order.delivery_charge_paise)}.`,
    orderId: order.id,
  });
}

/**
 * Opens a paid order for delivery. Runs in the payment's transaction, so nobody is
 * told before the payment is final.
 */
export async function openDelivery(client, order) {
  const code = String(randomInt(10_000)).padStart(4, '0');
  await client.query('INSERT INTO deliveries (order_id, code) VALUES ($1, $2)', [order.id, code]);
  await broadcastRequest(client, order);
}

/** Removes a request from every partner's screen. */
export const announceClosed = (client, orderId) =>
  afterCommit(client, () => sendToPartners('delivery:closed', { orderId }));

/** Use when an order is cancelled. Does nothing if it never reached delivery. */
export async function cancelDelivery(client, orderId) {
  await client.query("UPDATE deliveries SET status = 'CANCELLED' WHERE order_id = $1", [orderId]);
  announceClosed(client, orderId);
}

/**
 * Open requests this partner may accept: for today or a later day. Empty while the partner is
 * offline. A delivery whose day has passed without a partner is late, and the admin handles it.
 */
export async function listRequests(partnerId) {
  const { rows } = await query(
    `${DELIVERY_SELECT}
     JOIN delivery_partners p ON p.user_id = $1
     WHERE d.status = 'OPEN' AND p.is_online AND ${SAME_AREA} AND o.delivery_date >= $2
     ORDER BY o.delivery_date, o.paid_at LIMIT 100`,
    [partnerId, indiaDate()],
  );
  return rows.map(toRequest);
}

export async function listDeliveries(partnerId, { active, page, pageSize }) {
  const statuses = active ? ['ACCEPTED', 'PICKED_UP'] : ['DELIVERED', 'CANCELLED'];
  const where = 'WHERE d.partner_id = $1 AND d.status = ANY($2::delivery_status[])';
  const order = active ? 'o.delivery_date, d.accepted_at' : 'd.accepted_at DESC';
  const [deliveries, count] = await Promise.all([
    query(`${DELIVERY_SELECT} ${where} ORDER BY ${order}, o.id LIMIT $3 OFFSET $4`, [
      partnerId, statuses, pageSize, (page - 1) * pageSize,
    ]),
    query(`SELECT count(*) AS total FROM deliveries d ${where}`, [partnerId, statuses]),
  ]);
  return {
    deliveries: deliveries.rows.map(toDelivery),
    page,
    pageSize,
    total: count.rows[0].total,
  };
}

export async function getDelivery(partnerId, orderId) {
  const { rows } = await query(`${DELIVERY_SELECT} WHERE d.order_id = $1 AND d.partner_id = $2`, [
    orderId,
    partnerId,
  ]);
  if (!rows[0]) throw notFound('Delivery not found.');
  return toDelivery(rows[0]);
}

/**
 * Locks the order before its delivery, as every other change does. Waiting
 * partners therefore see the winner's result.
 */
export async function lockDelivery(client, orderId) {
  const { rows: orders } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [
    orderId,
  ]);
  const { rows: deliveries } = await client.query(
    'SELECT * FROM deliveries WHERE order_id = $1 FOR UPDATE',
    [orderId],
  );
  if (!deliveries[0]) throw notFound('Delivery not found.');
  return { order: orders[0], delivery: deliveries[0] };
}

/** The first partner to get here wins. The assignment cannot be given back by the partner. */
export async function acceptRequest(partnerId, orderId) {
  await withTransaction(async (client) => {
    const { order, delivery } = await lockDelivery(client, orderId);
    // The same partner tapped twice.
    if (delivery.partner_id === partnerId && delivery.status !== 'CANCELLED') return;
    if (delivery.status !== 'OPEN') {
      throw conflict('This delivery is no longer available.', 'DELIVERY_TAKEN');
    }
    if (order.delivery_date < indiaDate()) {
      throw conflict('The day for this delivery has passed. The admin will take care of it.', 'DELIVERY_DAY_PASSED');
    }

    const { rows } = await client.query(
      `SELECT p.is_online, ${SAME_AREA} AS in_area, u.full_name
       FROM delivery_partners p
       JOIN users u ON u.id = p.user_id
       JOIN seller_profiles s ON s.user_id = $2
       WHERE p.user_id = $1`,
      [partnerId, order.seller_id],
    );
    if (!rows[0].is_online) throw conflict('Go online to accept deliveries.', 'PARTNER_OFFLINE');
    if (!rows[0].in_area) throw conflict('This delivery is outside your area.', 'OUTSIDE_AREA');

    await client.query(
      `UPDATE deliveries SET partner_id = $2, status = 'ACCEPTED', accepted_at = now()
       WHERE order_id = $1`,
      [orderId, partnerId],
    );
    await client.query(
      `INSERT INTO delivery_events (order_id, partner_id, event, changed_by)
       VALUES ($1, $2, 'ACCEPTED', $2)`,
      [orderId, partnerId],
    );
    await notify(client, [order.customer_id, order.seller_id], {
      type: 'DELIVERY_ACCEPTED',
      title: 'Delivery partner assigned',
      body: `${rows[0].full_name} will deliver ${order.title} × ${order.quantity}.`,
      orderId,
    });
    announceClosed(client, orderId);
  });
  return getDelivery(partnerId, orderId);
}

async function lockOwnDelivery(client, partnerId, orderId) {
  const locked = await lockDelivery(client, orderId);
  if (locked.delivery.partner_id !== partnerId) throw notFound('Delivery not found.');
  return locked;
}

export async function pickUp(partnerId, orderId) {
  await withTransaction(async (client) => {
    const { order } = await lockOwnDelivery(client, partnerId, orderId);
    if (indiaDate() < order.delivery_date) {
      throw conflict(`Deliver this order on ${formatDate(order.delivery_date)}.`, 'TOO_EARLY');
    }
    await changeStatus(client, order, 'OUT_FOR_DELIVERY', partnerId);
    await client.query(
      "UPDATE deliveries SET status = 'PICKED_UP', picked_up_at = now() WHERE order_id = $1",
      [orderId],
    );
  });
  return getDelivery(partnerId, orderId);
}

/** Completes the order. From here the seller and the partner are owed their money. */
export async function finishDelivery(client, order, partnerId, changedBy) {
  await changeStatus(client, order, 'DELIVERED', changedBy);
  await client.query(
    "UPDATE deliveries SET status = 'DELIVERED', delivered_at = now() WHERE order_id = $1",
    [order.id],
  );
  await recordEarnings(client, order, partnerId);
}

/** The customer's code proves that the food was handed over. */
export async function completeDelivery(partnerId, orderId, code) {
  const problem = await withTransaction(async (client) => {
    const { order, delivery } = await lockOwnDelivery(client, partnerId, orderId);
    if (order.status === 'OUT_FOR_DELIVERY') {
      if (delivery.wrong_codes >= MAX_WRONG_CODES) {
        return conflict('Too many wrong codes. Contact the admin.', 'DELIVERY_CODE_LOCKED');
      }
      if (delivery.code !== code) {
        await client.query(
          'UPDATE deliveries SET wrong_codes = wrong_codes + 1 WHERE order_id = $1',
          [orderId],
        );
        // Returned, not thrown: throwing here would roll back the count.
        return new AppError(400, 'WRONG_DELIVERY_CODE', 'This code is not correct.');
      }
    }
    await finishDelivery(client, order, partnerId, partnerId);
    return null;
  });
  if (problem) throw problem;
  return getDelivery(partnerId, orderId);
}
