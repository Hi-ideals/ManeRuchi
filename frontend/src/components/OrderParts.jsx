import { Check, Navigation, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { formatMoment } from '../utils/format.js';
import { statusOf, stepsOf, VEHICLES } from '../utils/orders.js';
import { FoodPhoto } from './FoodCard.jsx';
import { Card, Pill } from './ui.jsx';

/** A seller sees a paid order as new, because it is their turn now. */
export function StatusPill({ status, forSeller = false, pickup = false }) {
  const { label, emoji, tone } = forSeller && status === 'PAID'
    ? { label: 'New', emoji: '🔔', tone: 'open' }
    : statusOf({ fulfilment: pickup ? 'PICKUP' : 'DELIVERY' }, status);
  return <Pill tone={tone}><span aria-hidden="true">{emoji}</span> {label}</Pill>;
}

export const photoOf = (order) => order.food.thumbUrl && { thumbUrl: order.food.thumbUrl };

/** One order in a list. `note` is the line under the title. */
export function OrderRow({ order, to, note, amount, forSeller, badge = null }) {
  return (
    <Link to={to} viewTransition className="tap flex gap-3.5 rounded-3xl bg-white p-3 shadow-card">
      <FoodPhoto image={photoOf(order)} className="size-24 shrink-0 rounded-2xl" />
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <h3 className="line-clamp-2 text-lg">{order.food.title} × {order.quantity}</h3>
        <p className="truncate text-sm text-muted">{note}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <StatusPill status={order.status} forSeller={forSeller} pickup={order.fulfilment === 'PICKUP'} />
            {badge}
          </span>
          <span className="font-display text-lg font-bold leading-none">{amount}</span>
        </div>
      </div>
    </Link>
  );
}

/** Where a paid order is on its way from the kitchen to the door. */
export function Progress({ order }) {
  const times = Object.fromEntries(order.timeline.map(({ status, at }) => [status, at]));
  const steps = stepsOf(order);
  const current = steps.indexOf(order.status);
  return (
    <ol>
      {steps.map((step, index) => {
        const done = Boolean(times[step]);
        const isCurrent = index === current;
        const { label, emoji } = statusOf(order, step);
        const look = done ? 'bg-leaf-600 text-white' : 'bg-wood-100 opacity-60 grayscale';
        return (
          <li key={step} className="relative flex gap-4 pb-5 last:pb-0" aria-current={isCurrent ? 'step' : undefined}>
            {index < steps.length - 1 && (
              <span className={`absolute left-5 top-10 h-[calc(100%-2.5rem)] w-0.5 ${index < current ? 'bg-leaf-600' : 'bg-line'}`} aria-hidden="true" />
            )}
            <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full text-xl ${isCurrent ? 'bg-gold-400 ring-4 ring-gold-100' : look}`}>
              {done && !isCurrent ? <Check className="size-5" strokeWidth={3} /> : emoji}
            </span>
            <span className={`pt-1 leading-tight ${done ? '' : 'text-muted'}`}>
              <span className={`block text-lg ${isCurrent ? 'font-bold' : 'font-medium'}`}>{label}</span>
              {done && <span className="text-sm text-muted">{formatMoment(times[step])}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Where to collect a pickup. The customer sees it only after paying. */
export function PickupCard({ kitchenName, place }) {
  const map = `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: `${place.address}, ${place.city} ${place.pincode}` })}`;
  const button = 'tap flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-display text-lg font-semibold';
  return (
    <Card>
      <p className="text-muted"><span aria-hidden="true">🏠</span> Pick up from</p>
      <h2 className="text-2xl">{kitchenName}</h2>
      <p className="text-lg leading-snug">{place.address}</p>
      <p className="text-lg leading-snug">{place.city} {place.pincode}</p>
      <div className="mt-4 flex gap-3">
        {place.phone && <a href={`tel:+91${place.phone}`} className={`${button} bg-leaf-600 text-white`}><Phone className="size-5" aria-hidden="true" /> Call</a>}
        <a href={map} target="_blank" rel="noreferrer" className={`${button} bg-wood-100 text-wood-800`}><Navigation className="size-5" aria-hidden="true" /> Map</a>
      </div>
    </Card>
  );
}

export function PartnerCard({ partner }) {
  return (
    <Card className="flex items-center gap-4">
      <span className="grid size-13 shrink-0 place-items-center rounded-full bg-gold-100 text-3xl" aria-hidden="true">{VEHICLES[partner.vehicleType]}</span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-sm text-muted">Delivery partner</p>
        <p className="truncate font-display text-xl font-bold">{partner.name}</p>
        {partner.vehicleNumber && <p className="text-muted">{partner.vehicleNumber}</p>}
      </div>
      {partner.phone && (
        <a href={`tel:+91${partner.phone}`} aria-label={`Call ${partner.name}`}
          className="tap grid size-13 place-items-center rounded-full bg-leaf-600 text-white"><Phone aria-hidden="true" /></a>
      )}
    </Card>
  );
}

/** Time left as 12:05, counting down every second. Empty when it is over. */
export function useCountdown(until) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  const seconds = until ? Math.floor((new Date(until) - now) / 1000) : 0;
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
}
