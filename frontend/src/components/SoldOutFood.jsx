import { Link } from 'react-router';
import { formatPrice } from '../utils/format.js';
import { FoodPhoto } from './FoodCard.jsx';
import { askedText, WantButton } from './WantButton.jsx';
import { BulkButton } from './BulkLink.jsx';
import { RatingBadge } from './Stars.jsx';

/** Sold-out food with an "I want this again" button on each, so the kitchen knows what to cook again. */
export function SoldOutFood({ listings, showKitchen = false }) {
  return (
    <div className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] md:gap-6">
      {listings.map((listing) => (
        <article key={listing.id} className="flex gap-3.5 rounded-3xl bg-white p-3 shadow-card md:flex-col md:p-0">
          <Link to={`/food/${listing.id}`} viewTransition className="relative shrink-0">
            <FoodPhoto image={listing.images[0]} className="size-24 rounded-2xl grayscale-[40%] md:aspect-[4/3] md:size-auto md:w-full md:rounded-b-none md:rounded-t-3xl" />
            <span className="absolute left-1.5 top-1.5 rounded-lg bg-ink/80 px-2 py-0.5 text-xs font-bold text-white md:left-3 md:top-3 md:text-sm">Sold out</span>
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-2 md:px-4 md:pb-4">
            <div className="min-w-0">
              <Link to={`/food/${listing.id}`} viewTransition><h3 className="line-clamp-2 text-lg leading-tight">{listing.title}</h3></Link>
              {showKitchen && (
                <Link to={`/kitchen/${listing.seller.id}`} viewTransition className="block truncate text-sm font-semibold text-wood-700 underline-offset-2 hover:underline">
                  {listing.seller.kitchenName}
                </Link>
              )}
              <p className="text-sm text-muted">{formatPrice(listing.pricePaise)}{listing.wantCount > 0 && ` · ${askedText(listing.wantCount)}`}</p>
              <RatingBadge rating={listing.rating} />
            </div>
            <div className="mt-auto flex flex-col gap-2">
              <WantButton listing={listing} className="min-h-11! w-full text-base!" />
              <BulkButton listing={listing} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
