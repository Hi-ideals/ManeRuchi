import { House, Truck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useIsMobile } from '../hooks/device.js';
import { formatDayTime, formatPrice } from '../utils/format.js';
import { Countdown } from './Countdown.jsx';
import { Reveal } from './Reveal.jsx';
import { RatingBadge } from './Stars.jsx';
import { Skeleton, VegMark } from './ui.jsx';

export function FoodPhoto({ image, size = 'thumb', alt = '', className = '', ...props }) {
  const [broken, setBroken] = useState(false);
  if (!image || broken) {
    return <div className={`grid place-items-center bg-wood-100 text-5xl ${className}`} aria-hidden="true">🍲</div>;
  }
  return (
    <img src={size === 'full' ? image.url : image.thumbUrl} alt={alt} loading="lazy" decoding="async" onError={() => setBroken(true)}
      className={`bg-wood-100 object-cover ${className}`} {...props} />
  );
}

const Deadline = ({ listing }) => <Countdown deadline={listing.orderDeadline} className="mt-2.5 w-full" />;

/** The day, with how the food is had: a van for delivery, a house when it is pickup only. */
const DeliveredOn = ({ listing }) => {
  const Icon = listing.offersDelivery ? Truck : House;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-leaf-700">
      <Icon className="size-4 shrink-0" aria-hidden="true" /> {listing.offersDelivery ? '' : 'Pickup '}{formatDayTime(listing.deliveryDate, listing.deliveryTime)}
    </span>
  );
};

/** Pickup is worth knowing before opening the food: it has no delivery charge. */
const PickupBadge = ({ listing, className = '' }) => listing.offersPickup && listing.offersDelivery && (
  <span className={`absolute rounded-lg bg-white/95 px-2 py-0.5 text-xs font-bold text-wood-800 shadow-card ${className}`}>🏠 Pickup too</span>
);

export function FoodCard({ listing, className = '' }) {
  return (
    <Link to={`/food/${listing.id}`} viewTransition
      className={`tap group flex flex-col rounded-3xl bg-white shadow-card ${className}`}>
      <div className="relative overflow-hidden rounded-t-3xl">
        <FoodPhoto image={listing.images[0]}
          className="aspect-[4/3] w-full transition-transform duration-500 group-hover:scale-105" />
        <PickupBadge listing={listing} className="left-3 top-3 text-sm!" />
        <span className="absolute bottom-3 right-3 rounded-xl bg-gold-400 px-3 py-0.5 font-display text-xl font-bold text-wood-900">
          {formatPrice(listing.pricePaise)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-xl">{listing.title}</h3>
          <VegMark />
        </div>
        <p className="mt-0.5 truncate text-muted">{listing.seller.kitchenName}, {listing.seller.city}</p>
        <RatingBadge rating={listing.rating} className="mt-1" />
        <div className="mt-auto flex flex-wrap gap-x-3 gap-y-0.5 pt-2.5">
          <DeliveredOn listing={listing} />
          <Deadline listing={listing} />
        </div>
      </div>
    </Link>
  );
}

/** The compact form used in phone lists. */
export function FoodRow({ listing }) {
  return (
    <Link to={`/food/${listing.id}`} viewTransition className="tap block rounded-3xl bg-white p-3 shadow-card">
      <div className="flex gap-3.5">
        <div className="relative shrink-0">
          <FoodPhoto image={listing.images[0]} className="size-28 rounded-2xl" />
          <PickupBadge listing={listing} className="bottom-1.5 left-1.5" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col py-0.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 text-lg">{listing.title}</h3>
            <VegMark />
          </div>
          <p className="truncate text-sm text-muted">{listing.seller.kitchenName}</p>
          <RatingBadge rating={listing.rating} />
          <div className="mt-auto flex items-end justify-between gap-2">
            <DeliveredOn listing={listing} />
            <span className="font-display text-xl font-bold leading-none">{formatPrice(listing.pricePaise)}</span>
          </div>
        </div>
      </div>
      <Deadline listing={listing} />
    </Link>
  );
}

const GRID = 'grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] md:gap-6';

export function FoodGrid({ listings }) {
  const Item = useIsMobile() ? FoodRow : FoodCard;
  // Each card slides in as it scrolls into view, one after another along a row.
  return (
    <div className={GRID}>
      {listings.map((listing, index) => (
        <Reveal key={listing.id} index={index % 4} className="grid"><Item listing={listing} /></Reveal>
      ))}
    </div>
  );
}

export function FoodGridSkeleton({ count = 4 }) {
  return (
    <div className={GRID} aria-busy="true" aria-label="Loading food">
      {Array.from({ length: count }, (_, index) => <Skeleton key={index} className="h-34 rounded-3xl md:h-76" />)}
    </div>
  );
}
