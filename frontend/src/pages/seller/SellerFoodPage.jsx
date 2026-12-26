import { useInfiniteQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { allOf } from '../../api/paged.js';
import { ownListingsQuery } from '../../api/seller.js';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { ListingPill } from '../../components/ListingPill.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { Button, Chip, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDayTime, formatPrice } from '../../utils/format.js';

const FILTERS = [['', 'All'], ['PUBLISHED', 'On the menu'], ['DRAFT', 'Drafts'], ['CLOSED', 'Stopped']];

export function SellerFoodPage() {
  useTitle('My food');
  const [status, setStatus] = useState('');
  const query = useInfiniteQuery(ownListingsQuery({ status }));
  const listings = allOf(query, 'listings');
  return (
    <TabPage title="My food">
      <Button to="/seller/food/new" className="w-full"><Plus className="size-5" aria-hidden="true" /> Add food to sell</Button>
      <div className="scroll-row -mx-4 my-4 scroll-px-4 gap-2 px-4 md:mx-0 md:px-0">
        {FILTERS.map(([value, label]) => <Chip key={label} selected={status === value} onClick={() => setStatus(value)}>{label}</Chip>)}
      </div>
      {query.isPending && <Skeleton className="h-30 rounded-3xl" />}
      {query.isError && !listings.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !listings.length && (
        <Notice emoji="👩‍🍳" title={status ? 'Nothing here' : 'What do you cook best?'}>
          {status ? 'Try another filter.' : 'Add a photo, a price and a day. Customers near you can order it right away.'}
        </Notice>
      )}
      <div className="flex flex-col gap-3">
        {listings.map((listing) => (
          <Link key={listing.id} to={`/seller/food/${listing.id}`} viewTransition className="tap flex gap-3.5 rounded-3xl bg-white p-3 shadow-card">
            <FoodPhoto image={listing.images[0]} className="size-24 shrink-0 rounded-2xl" />
            <div className="flex min-w-0 flex-1 flex-col py-0.5">
              <h2 className="line-clamp-2 text-lg">{listing.title}</h2>
              <p className="text-sm text-muted">
                {formatDayTime(listing.deliveryDate, listing.deliveryTime)} · {listing.quantityTotal - listing.quantityAvailable} of {listing.quantityTotal} sold
              </p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <ListingPill listing={listing} />
                  {listing.wantCount > 0 && <Pill tone="done">🙋 {listing.wantCount} want it</Pill>}
                </span>
                <span className="font-display text-lg font-bold leading-none">{formatPrice(listing.pricePaise)}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
      <LoadMore query={query} />
    </TabPage>
  );
}
