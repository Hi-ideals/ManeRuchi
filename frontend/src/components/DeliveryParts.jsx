import { Pill } from './ui.jsx';

/** From which area to which area. Exact addresses follow once the delivery is accepted. */
export const Route = ({ pickup, drop }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 leading-tight">
    <dt className="text-xl"><span aria-hidden="true">🍲</span><span className="sr-only">From</span></dt>
    <dd><strong>{pickup.kitchenName}</strong><span className="block text-muted">{pickup.city} {pickup.pincode}</span></dd>
    <dt className="text-xl"><span aria-hidden="true">🏠</span><span className="sr-only">To</span></dt>
    <dd className="self-center text-muted">{drop.city} {drop.pincode}</dd>
  </dl>
);

const STATUS = {
  OPEN: ['Looking for a partner', 'urgent', '📣'],
  ACCEPTED: ['To pick up', 'open', '📦'],
  PICKED_UP: ['On the way', 'open', '🛵'],
  DELIVERED: ['Delivered', 'done', '✅'],
  CANCELLED: ['Cancelled', 'closed', '🚫'],
};
export function DeliveryPill({ status }) {
  const [label, tone, emoji] = STATUS[status];
  return <Pill tone={tone}><span aria-hidden="true">{emoji}</span> {label}</Pill>;
}
