/** `customer` and `seller` explain the status to each side. */
export const ORDER_STATUS = {
  PENDING_PAYMENT: {
    label: 'Not paid yet', emoji: '⏳', tone: 'urgent', customer: 'Your food is reserved for a few minutes. Pay to confirm it.',
  },
  PAID: {
    label: 'Confirmed', emoji: '🎉', tone: 'open', customer: 'The kitchen has your order and will start cooking on the day.',
    seller: 'Start cooking when it is time. The customer will be told.',
  },
  PREPARING: {
    label: 'Cooking', emoji: '🍳', tone: 'open', customer: 'Your food is in the kitchen right now.',
    seller: 'Mark it as ready once it is packed.',
  },
  READY: {
    label: 'Ready', emoji: '🥡', tone: 'open', customer: 'Packed and waiting for the delivery partner.',
    seller: 'The delivery partner will come to pick it up.',
  },
  OUT_FOR_DELIVERY: {
    label: 'On the way', emoji: '🛵', tone: 'open', customer: 'Keep your 4-digit code ready for the delivery partner.',
    seller: 'The delivery partner has picked it up.',
  },
  DELIVERED: {
    label: 'Delivered', emoji: '😋', tone: 'done', customer: 'Enjoy your meal!', seller: 'It reached the customer. Your earning is added.',
  },
  CANCELLED: { label: 'Cancelled', emoji: '🚫', tone: 'closed', customer: 'This order was cancelled.', seller: 'Do not prepare this order.' },
  EXPIRED: { label: 'Expired', emoji: '⌛', tone: 'closed', customer: 'It was not paid in time, so nothing was charged.' },
};

export const STEPS = ['PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const PICKUP_STEPS = ['PAID', 'PREPARING', 'READY', 'DELIVERED'];

/** A pickup has no ride: it is ready, then collected at the kitchen. */
const PICKUP_STATUS = {
  READY: {
    label: 'Ready to pick up', emoji: '🥡', customer: 'Go to the kitchen and show your 4-digit code.',
    seller: 'The customer comes to collect it. Enter their code when they do.',
  },
  DELIVERED: {
    label: 'Picked up', emoji: '😋', customer: 'Enjoy your meal!', seller: 'The customer collected it. Your earning is added.',
  },
};

export const isPickup = (order) => order.fulfilment === 'PICKUP';
export const stepsOf = (order) => (isPickup(order) ? PICKUP_STEPS : STEPS);
/** The label, emoji and texts of an order's status, as its kind of order calls them. */
export const statusOf = (order, status = order.status) => ({
  ...ORDER_STATUS[status],
  ...(isPickup(order) && PICKUP_STATUS[status]),
});
export const VEHICLES = { BICYCLE: '🚲', SCOOTER: '🛵', MOTORCYCLE: '🏍️', CAR: '🚗' };
