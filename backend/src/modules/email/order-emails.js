import { afterCommit, query } from '../../config/db.js';
import { formatPaise, formatTime } from '../../utils/format.js';
import { render } from './layout.js';
import { queueEmail } from './mailer.js';

const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** '2026-12-27' becomes 'Sun, 27 Dec'. */
const dayOf = (date) => longDate.format(new Date(`${date}T00:00:00Z`));
/** The delivery day, with the time when the seller set one. */
const whenOf = (o) => (o.delivery_time ? `${dayOf(o.delivery_date)}, ${formatTime(o.delivery_time)}` : dayOf(o.delivery_date));
const firstName = (name) => String(name).trim().split(/\s+/)[0];

const ORDER = `
  SELECT o.*, s.kitchen_name, s.pickup_address, s.city AS seller_city, s.pincode AS seller_pincode,
    su.phone AS seller_phone,
    c.email AS customer_email, c.full_name AS customer_name, c.deleted_at AS customer_deleted,
    su.email AS seller_email, su.full_name AS seller_name, su.deleted_at AS seller_deleted,
    (SELECT sum(r.amount_paise) FROM refunds r JOIN payments p ON p.id = r.payment_id
     WHERE p.order_id = o.id AND r.status <> 'FAILED') AS refund_paise
  FROM orders o
  JOIN seller_profiles s ON s.user_id = o.seller_id
  JOIN users c ON c.id = o.customer_id
  JOIN users su ON su.id = o.seller_id
  WHERE o.id = $1`;

const food = (o) => `${o.title} × ${o.quantity}`;
const number = (o) => `MR${o.order_number}`;

function deliveryRows(o) {
  if (o.fulfilment === 'PICKUP') {
    return [
      ['Pick up on', whenOf(o)],
      ['Pick up at', `${o.kitchen_name}\n${o.pickup_address}\n${o.seller_city} ${o.seller_pincode}`],
      ['Kitchen phone', o.seller_phone],
      ['Pickup code', `${o.pickup_code} (show it at the kitchen)`],
    ];
  }
  const a = o.delivery_address;
  return [
    ['Delivery on', whenOf(o)],
    ['Deliver to', [a.recipientName ?? a.recipient_name, a.line1, a.landmark, `${a.city} ${a.pincode}`].filter(Boolean).join('\n')],
  ];
}

function customerReceipt(o) {
  const rows = [
    ['Order', number(o)],
    ['Food', food(o)],
    ['From', o.kitchen_name],
    ...deliveryRows(o),
    ['Food price', `${formatPaise(o.unit_price_paise)} × ${o.quantity} = ${formatPaise(o.unit_price_paise * o.quantity)}`],
    ...(o.fulfilment === 'DELIVERY' ? [['Delivery charge', formatPaise(o.delivery_charge_paise)]] : []),
    ['Total paid', formatPaise(o.total_paise)],
  ];
  return {
    kind: 'ORDER_PAID',
    userId: o.customer_id,
    to: o.customer_email,
    subject: `Order ${number(o)} confirmed: ${food(o)}`,
    ...render({
      heading: 'Your order is confirmed 🎉',
      intro: `Hi ${firstName(o.customer_name)}, we received your payment. ${o.kitchen_name} will cook ${o.title} fresh for you.`,
      rows,
      note: o.fulfilment === 'PICKUP'
        ? 'Show your pickup code at the kitchen to collect your food.'
        : 'We will tell you when it is ready and on its way.',
      button: { label: 'See your order', path: `/orders/${o.id}` },
      footer: 'Keep this email as your receipt.',
    }),
  };
}

function customerCancelled(o) {
  const refund = o.refund_paise ?? o.total_paise;
  return {
    kind: 'ORDER_CANCELLED',
    userId: o.customer_id,
    to: o.customer_email,
    subject: `Order ${number(o)} cancelled: your ${formatPaise(refund)} is being refunded`,
    ...render({
      heading: 'Your order was cancelled',
      intro: `Hi ${firstName(o.customer_name)}, sorry, your order for ${food(o)} from ${o.kitchen_name} was cancelled.`,
      rows: [
        ['Order', number(o)],
        ['Food', food(o)],
        ...(o.cancel_reason ? [['Reason', o.cancel_reason]] : []),
        ['Refund', formatPaise(refund)],
      ],
      note: 'The full amount goes back to the account or card you paid with. It usually arrives in 5 to 7 working days.',
      button: { label: 'See your order', path: `/orders/${o.id}` },
    }),
  };
}

function sellerNewOrder(o) {
  return {
    kind: 'ORDER_PAID',
    userId: o.seller_id,
    to: o.seller_email,
    subject: `New order ${number(o)}: ${food(o)} for ${whenOf(o)}`,
    ...render({
      heading: 'You have a new order 🎉',
      intro: `${firstName(o.customer_name)} paid for ${food(o)}.`,
      rows: [
        ['Order', number(o)],
        ['Food', food(o)],
        ['Cook on', dayOf(o.preparation_date)],
        [o.fulfilment === 'PICKUP' ? 'Customer picks up on' : 'Delivery on', whenOf(o)],
        ['How', o.fulfilment === 'PICKUP' ? 'The customer collects it from your kitchen' : 'A delivery partner collects it from you'],
        ['Customer', firstName(o.customer_name)],
      ],
      button: { label: 'Open the order', path: `/seller/orders/${o.id}` },
    }),
  };
}

function sellerCancelled(o) {
  return {
    kind: 'ORDER_CANCELLED',
    userId: o.seller_id,
    to: o.seller_email,
    subject: `Order ${number(o)} cancelled: do not cook ${o.title}`,
    ...render({
      heading: 'An order was cancelled',
      intro: `Please do not prepare ${food(o)} for ${whenOf(o)}. The order was cancelled.`,
      rows: [
        ['Order', number(o)],
        ['Food', food(o)],
        ['Was for', whenOf(o)],
        ...(o.cancel_reason ? [['Reason', o.cancel_reason]] : []),
      ],
      button: { label: 'Open the order', path: `/seller/orders/${o.id}` },
    }),
  };
}

/** Builds and sends the emails for an order that was just paid or cancelled. */
export async function sendOrderEmails(orderId, status) {
  const { rows } = await query(ORDER, [orderId]);
  const o = rows[0];
  // An order that was never paid is not news to anyone.
  if (!o?.paid_at) return;
  const emails = status === 'PAID'
    ? [!o.customer_deleted && customerReceipt(o), !o.seller_deleted && sellerNewOrder(o)]
    : [!o.customer_deleted && customerCancelled(o), !o.seller_deleted && sellerCancelled(o)];
  for (const email of emails.filter(Boolean)) await queueEmail({ ...email, orderId });
}

/** Called inside the transaction that changes the status; the emails go after it commits. */
export function emailStatusChange(client, order, status) {
  if (status !== 'PAID' && status !== 'CANCELLED') return;
  // After the commit, so the refund and the reason saved later in the transaction are included.
  afterCommit(client, () => {
    sendOrderEmails(order.id, status).catch((error) => console.error('Order emails failed:', error.message));
  });
}
