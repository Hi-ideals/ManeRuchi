import { conflict } from '../../utils/errors.js';
import { emailStatusChange } from '../email/order-emails.js';
import { notifyStatusChange } from './order-notifications.js';

const NEXT = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED', 'EXPIRED'],
  PAID: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  // A delivery goes on the road. A pickup is handed over at the kitchen.
  READY: ['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const logChange = (client, orderId, from, to, changedBy) =>
  client.query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
     VALUES ($1, $2, $3, $4)`,
    [orderId, from, to, changedBy],
  );

export const logNewOrder = (client, order) =>
  logChange(client, order.id, null, order.status, order.customer_id);

/**
 * The only way an order changes status. It also keeps history and tells the people involved. `order` must be a row locked in this
 * transaction. `changedBy` is null when the system makes the change.
 */
const isWrongWay = ({ status, fulfilment }, to) =>
  status === 'READY' && to === (fulfilment === 'PICKUP' ? 'OUT_FOR_DELIVERY' : 'DELIVERED');

export async function changeStatus(client, order, to, changedBy = null) {
  if (!NEXT[order.status].includes(to) || isWrongWay(order, to)) {
    throw conflict(
      `An order that is ${order.status} cannot become ${to}.`,
      'INVALID_STATUS_CHANGE',
    );
  }
  await client.query('UPDATE orders SET status = $2, updated_at = now() WHERE id = $1', [
    order.id,
    to,
  ]);
  await logChange(client, order.id, order.status, to, changedBy);
  await notifyStatusChange(client, order, to);
  emailStatusChange(client, order, to);
}

export const returnStock = (client, order) =>
  client.query('UPDATE listings SET quantity_available = quantity_available + $2 WHERE id = $1', [
    order.listing_id,
    order.quantity,
  ]);

/** Ends an unpaid order and puts its reserved stock back on sale. */
export async function releaseUnpaidOrder(client, order, to, changedBy = null) {
  await changeStatus(client, order, to, changedBy);
  await returnStock(client, order);
}
