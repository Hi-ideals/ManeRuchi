import { query, withTransaction } from '../../config/db.js';
import { hhmm, indiaDate } from '../../utils/dates.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { formatDate } from '../../utils/format.js';
import { listingImages } from '../../utils/image-store.js';
import { cancelDelivery } from '../delivery/dispatch.service.js';
import { recordEarnings } from '../payouts/payouts.service.js';
import { collectMissedPayments } from '../payments/payments.service.js';
import { queueRefund, sendRefund } from '../payments/refunds.service.js';
import { toOwnReview } from '../reviews/reviews.service.js';
import { changeStatus, releaseUnpaidOrder, returnStock } from './order-status.js';

const ORDER_SELECT = `
  SELECT o.*, s.kitchen_name, s.city AS seller_city, c.full_name AS customer_name,
    s.pickup_address, s.pincode AS seller_pincode, su.phone AS seller_phone, c.phone AS customer_phone,
    (SELECT i.file_key FROM listing_images i
     WHERE i.listing_id = o.listing_id ORDER BY i.position LIMIT 1) AS image_key,
    (SELECT json_build_object('status', r.status, 'amountPaise', r.amount_paise)
     FROM refunds r JOIN payments p ON p.id = r.payment_id
     WHERE p.order_id = o.id ORDER BY r.created_at DESC LIMIT 1) AS refund,
    (SELECT json_build_object('name', du.full_name, 'phone', du.phone,
       'vehicleType', dp.vehicle_type, 'vehicleNumber', dp.vehicle_number)
     FROM deliveries d
     JOIN users du ON du.id = d.partner_id
     JOIN delivery_partners dp ON dp.user_id = d.partner_id
     WHERE d.order_id = o.id) AS delivery_partner,
    (SELECT d.code FROM deliveries d
     WHERE d.order_id = o.id AND d.status IN ('OPEN', 'ACCEPTED', 'PICKED_UP')) AS delivery_code,
    (SELECT row_to_json(rv) FROM reviews rv WHERE rv.order_id = o.id) AS review`;
const ORDER_FROM = `
  FROM orders o
  JOIN seller_profiles s ON s.user_id = o.seller_id
  JOIN users c ON c.id = o.customer_id
  JOIN users su ON su.id = o.seller_id`;

/** The partner's phone is shared only while there is something to deliver. */
const toDeliveryPartner = ({ delivery_partner: partner, status }) =>
  partner && {
    ...partner,
    phone: ['DELIVERED', 'CANCELLED'].includes(status) ? null : partner.phone,
  };

const toOrder = (row) => ({
  id: row.id,
  orderNumber: `MR${row.order_number}`,
  status: row.status,
  fulfilment: row.fulfilment,
  food: {
    listingId: row.listing_id,
    title: row.title,
    foodType: row.food_type,
    thumbUrl: row.image_key && listingImages.urls(row.image_key).thumbUrl,
  },
  quantity: row.quantity,
  unitPricePaise: row.unit_price_paise,
  foodTotalPaise: row.unit_price_paise * row.quantity,
  preparationDate: row.preparation_date,
  deliveryDate: row.delivery_date,
  deliveryTime: hhmm(row.delivery_time),
  createdAt: row.created_at,
  paidAt: row.paid_at,
  cancelReason: row.cancel_reason,
  deliveryPartner: toDeliveryPartner(row),
  // The customer's stars for this order, once they rate it.
  review: toOwnReview(row.review) ?? null,
});

const isWaitingForPickup = (row) =>
  row.fulfilment === 'PICKUP' && ['PAID', 'PREPARING', 'READY'].includes(row.status);

/** The kitchen's address is private until the customer has paid for a pickup. */
function toPickupPlace(row) {
  if (row.fulfilment !== 'PICKUP' || !row.paid_at || row.status === 'CANCELLED') return null;
  return {
    address: row.pickup_address,
    city: row.seller_city,
    pincode: row.seller_pincode,
    phone: isWaitingForPickup(row) ? row.seller_phone : null,
  };
}

const toCustomerOrder = (row) => ({
  ...toOrder(row),
  deliveryChargePaise: row.delivery_charge_paise,
  totalPaise: row.total_paise,
  deliveryAddress: row.delivery_address,
  seller: { id: row.seller_id, kitchenName: row.kitchen_name, city: row.seller_city },
  payBefore: row.status === 'PENDING_PAYMENT' ? row.reserved_until : null,
  refund: row.refund,
  // For the customer only: they give it to the partner, or show it at the kitchen.
  deliveryCode: row.fulfilment === 'PICKUP' ? (isWaitingForPickup(row) ? row.pickup_code : null) : row.delivery_code,
  pickup: toPickupPlace(row),
});

/**
 * Sellers do not deliver, so they see the customer's name but no address. For a pickup
 * they get the phone number until the food is collected, to agree on a time.
 */
const toSellerOrder = (row) => ({
  ...toOrder(row),
  commissionPaise: row.commission_paise,
  earningPaise: row.unit_price_paise * row.quantity - row.commission_paise,
  customer: { name: row.customer_name, phone: isWaitingForPickup(row) ? row.customer_phone : null },
});

async function getTimeline(orderId) {
  const { rows } = await query(
    `SELECT to_status AS status, created_at AS at FROM order_status_history
     WHERE order_id = $1 ORDER BY id`,
    [orderId],
  );
  return rows;
}

async function listOrders(where, values, orderBy, { page, pageSize }, toView) {
  const limit = `LIMIT $${values.length + 1} OFFSET $${values.length + 2}`;
  const [orders, count] = await Promise.all([
    query(`${ORDER_SELECT} ${ORDER_FROM} WHERE ${where} ORDER BY ${orderBy} ${limit}`, [
      ...values,
      pageSize,
      (page - 1) * pageSize,
    ]),
    query(`SELECT count(*)::int AS total FROM orders o WHERE ${where}`, values),
  ]);
  return { orders: orders.rows.map(toView), page, pageSize, total: count.rows[0].total };
}

const CUSTOMER_ORDERS = 'o.customer_id = $1';
// A seller never sees an order that was not paid for.
const SELLER_ORDERS = 'o.seller_id = $1 AND o.paid_at IS NOT NULL';

const OPEN_ORDERS = "('PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY')";

async function getOrder(scope, userId, id, toView) {
  const { rows } = await query(
    `${ORDER_SELECT} ${ORDER_FROM} WHERE ${scope} AND o.id = $2`,
    [userId, id],
  );
  if (!rows[0]) throw notFound('Order not found.');
  return { ...toView(rows[0]), timeline: await getTimeline(id) };
}

async function lockOrder(client, scope, userId, id) {
  const { rows } = await client.query(
    `SELECT o.* FROM orders o WHERE ${scope} AND o.id = $2 FOR UPDATE`,
    [userId, id],
  );
  if (!rows[0]) throw notFound('Order not found.');
  return rows[0];
}

export const listCustomerOrders = (customerId, { status, ...page }) =>
  listOrders(
    `${CUSTOMER_ORDERS} AND ($2::order_status IS NULL OR o.status = $2)`,
    [customerId, status ?? null],
    'o.created_at DESC, o.id',
    page,
    toCustomerOrder,
  );

export const getCustomerOrder = (customerId, id) =>
  getOrder(CUSTOMER_ORDERS, customerId, id, toCustomerOrder);

/** Customers can cancel only before paying. Later cancellations go through the admin. */
export async function cancelUnpaidOrder(customerId, id) {
  await withTransaction(async (client) => {
    const order = await lockOrder(client, CUSTOMER_ORDERS, customerId, id);
    if (order.status !== 'PENDING_PAYMENT') {
      throw conflict('Only unpaid orders can be cancelled here.', 'ORDER_NOT_CANCELLABLE');
    }
    await releaseUnpaidOrder(client, order, 'CANCELLED', customerId);
  });
  return getCustomerOrder(customerId, id);
}

export const listSellerOrders = (sellerId, { status, listingId, ...page }) =>
  listOrders(
    `${SELLER_ORDERS} AND ($2::order_status IS NULL OR o.status = $2)
     AND ($3::uuid IS NULL OR o.listing_id = $3)`,
    [sellerId, status ?? null, listingId ?? null],
    // Open orders first, the next delivery on top. Then the finished ones, the latest on top.
    `o.status IN ${OPEN_ORDERS} DESC,
     CASE WHEN o.status IN ${OPEN_ORDERS} THEN o.delivery_date END,
     o.delivery_date DESC, o.created_at DESC, o.id`,
    page,
    toSellerOrder,
  );

export const getSellerOrder = (sellerId, id) => getOrder(SELLER_ORDERS, sellerId, id, toSellerOrder);

/** How many orders are at each step, and how much of each food is still to be cooked per day. */
export async function getSellerOverview(sellerId) {
  const [counts, cooking] = await Promise.all([
    query(
      `SELECT o.status, count(*)::int AS total FROM orders o
       WHERE ${SELLER_ORDERS} AND o.status IN ${OPEN_ORDERS} GROUP BY o.status`,
      [sellerId],
    ),
    query(
      `SELECT o.preparation_date AS "preparationDate", o.listing_id AS "listingId", o.status,
              min(o.title) AS title, sum(o.quantity)::int AS quantity, count(*)::int AS orders
       FROM orders o
       WHERE ${SELLER_ORDERS} AND o.status IN ('PAID', 'PREPARING')
       GROUP BY o.preparation_date, o.listing_id, o.status
       ORDER BY o.preparation_date, title, o.status`,
      [sellerId],
    ),
  ]);
  return {
    counts: Object.fromEntries(counts.rows.map(({ status, total }) => [status, total])),
    cooking: cooking.rows,
  };
}

const MAX_WRONG_CODES = 5;

/** The seller enters the customer's code when the food is collected. */
export async function handOverPickup(sellerId, id, code) {
  const problem = await withTransaction(async (client) => {
    const order = await lockOrder(client, SELLER_ORDERS, sellerId, id);
    if (order.fulfilment !== 'PICKUP') {
      throw conflict('A delivery partner brings this order.', 'NOT_A_PICKUP');
    }
    if (order.status !== 'READY') throw conflict('Mark the food as ready first.', 'NOT_READY');
    if (indiaDate() < order.delivery_date) {
      throw conflict(`This order is for ${formatDate(order.delivery_date)}.`, 'TOO_EARLY');
    }
    if (order.wrong_pickup_codes >= MAX_WRONG_CODES) {
      return conflict('Too many wrong codes. Contact the admin.', 'PICKUP_CODE_LOCKED');
    }
    if (order.pickup_code !== code) {
      await client.query('UPDATE orders SET wrong_pickup_codes = wrong_pickup_codes + 1 WHERE id = $1', [id]);
      // Returned, not thrown: throwing would roll back the count.
      return new AppError(400, 'WRONG_PICKUP_CODE', 'This code is not correct.');
    }
    await completePickup(client, order, sellerId);
    return null;
  });
  if (problem) throw problem;
  return getSellerOrder(sellerId, id);
}

async function completePickup(client, order, changedBy) {
  await changeStatus(client, order, 'DELIVERED', changedBy);
  await recordEarnings(client, order);
}

/** For when the customer cannot show the code. */
export async function completePickupByAdmin(adminId, id, note) {
  await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw notFound('Order not found.');
    if (rows[0].fulfilment !== 'PICKUP') throw conflict('This order is delivered.', 'NOT_A_PICKUP');
    await completePickup(client, rows[0], adminId);
    await client.query('UPDATE orders SET completed_note = $2 WHERE id = $1', [id, note]);
  });
}

export async function updateSellerOrderStatus(sellerId, id, status) {
  await withTransaction(async (client) => {
    const order = await lockOrder(client, SELLER_ORDERS, sellerId, id);
    await changeStatus(client, order, status, sellerId);
  });
  return getSellerOrder(sellerId, id);
}

/** Cancels an order at any point before it is delivered and refunds it in full. */
export async function cancelOrderByAdmin(adminId, id, reason) {
  const refundId = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [id]);
    const order = rows[0];
    if (!order) throw notFound('Order not found.');
    await changeStatus(client, order, 'CANCELLED', adminId);
    await cancelDelivery(client, id);
    await client.query('UPDATE orders SET cancel_reason = $2 WHERE id = $1', [id, reason]);
    // Once cooking has begun, the portions cannot be sold again.
    if (['PENDING_PAYMENT', 'PAID'].includes(order.status)) await returnStock(client, order);
    if (!order.paid_at) return null;

    // A second payment for the same order already has its own refund.
    const { rows: payments } = await client.query(
      `SELECT p.* FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id
       WHERE p.order_id = $1 AND p.status = 'CAPTURED' AND r.id IS NULL`,
      [id],
    );
    return payments[0] ? queueRefund(client, payments[0], reason, adminId) : null;
  });
  if (refundId) await sendRefund(refundId);
}

/** An order whose payment window is open gets 5 more minutes, in case the money is on its way. */
const UNPAID_TOO_LONG = `status = 'PENDING_PAYMENT' AND reserved_until <= now() -
  CASE WHEN razorpay_order_id IS NULL THEN interval '0' ELSE interval '5 minutes' END`;

/** Expires unpaid orders whose time is up and returns how many. */
export async function expireUnpaidOrders() {
  const { rows } = await query(
    `SELECT id, razorpay_order_id, reserved_until < now() - interval '1 hour' AS long_overdue
     FROM orders WHERE ${UNPAID_TOO_LONG}
     ORDER BY reserved_until LIMIT 200`,
  );
  let expired = 0;
  for (const { id, razorpay_order_id: razorpayOrderId, long_overdue: longOverdue } of rows) {
    // Money may have come in without anyone telling us. If so, the order is paid, not expired.
    // While Razorpay cannot be asked, wait, but not for ever: money that comes later is refunded.
    if (razorpayOrderId && !(await collectMissedPayments(razorpayOrderId)) && !longOverdue) continue;
    await withTransaction(async (client) => {
      // Skip an order that is being paid or cancelled at this moment.
      const { rows: locked } = await client.query(
        `SELECT * FROM orders WHERE id = $1 AND ${UNPAID_TOO_LONG}
         FOR UPDATE SKIP LOCKED`,
        [id],
      );
      if (!locked[0]) return;
      await releaseUnpaidOrder(client, locked[0], 'EXPIRED');
      expired += 1;
    });
  }
  return expired;
}
