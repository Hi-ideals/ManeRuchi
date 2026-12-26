import { formatWhen } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';

/** Who hears about each new status, and what they are told. */
const MESSAGES = {
  PAID: {
    customer: (o) => ['Order confirmed', `We received your payment for ${o.food}.`],
    seller: (o) => ['New order', `${o.food}, for ${o.pickup ? 'pickup' : 'delivery'} on ${o.date}.`],
  },
  PREPARING: {
    customer: (o) => ['Your food is being prepared', `${o.food} is in the kitchen now.`],
  },
  READY: {
    customer: (o) => (o.pickup
      ? ['Ready to pick up', `${o.food} is ready. Show your code at the kitchen.`]
      : ['Your food is ready', `${o.food} is waiting for pickup.`]),
    partner: (o) => ['Ready for pickup', `${o.food} is ready at the kitchen.`],
  },
  OUT_FOR_DELIVERY: {
    customer: (o) => ['Out for delivery', `${o.food} is on its way to you.`],
    seller: (o) => ['Picked up', `${o.food} was picked up.`],
  },
  DELIVERED: {
    customer: (o) => ['Delivered', `Enjoy your ${o.food}!`],
    seller: (o) => (o.pickup
      ? ['Picked up', `${o.food} was collected by the customer.`]
      : ['Delivered', `${o.food} reached the customer.`]),
  },
  CANCELLED: {
    customer: (o) => ['Order cancelled', `Your order for ${o.food} was cancelled.`],
    seller: (o) => ['Order cancelled', `Do not prepare ${o.food}. The order was cancelled.`],
    partner: (o) => ['Delivery cancelled', `The delivery of ${o.food} was cancelled.`],
  },
};

export async function notifyStatusChange(client, order, status) {
  const messages = MESSAGES[status];
  // An order that was never paid is not news to anyone.
  if (!messages || (order.status === 'PENDING_PAYMENT' && status === 'CANCELLED')) return;

  const { rows } = await client.query('SELECT partner_id FROM deliveries WHERE order_id = $1', [
    order.id,
  ]);
  const people = {
    customer: order.customer_id,
    seller: order.seller_id,
    partner: rows[0]?.partner_id,
  };
  const details = {
    food: `${order.title} × ${order.quantity}`,
    date: formatWhen(order.delivery_date, order.delivery_time),
    pickup: order.fulfilment === 'PICKUP',
  };
  for (const [person, write] of Object.entries(messages)) {
    if (!people[person]) continue;
    const [title, body] = write(details);
    await notify(client, [people[person]], {
      type: `ORDER_${status}`,
      title,
      body,
      orderId: order.id,
    });
  }
}
