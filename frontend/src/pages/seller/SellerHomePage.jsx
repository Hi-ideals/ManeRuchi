import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, Settings2 } from 'lucide-react';
import { Link } from 'react-router';
import { sellerBulkRequestsQuery } from '../../api/bulk.js';
import { kitchenQuery, overviewQuery, requestsQuery } from '../../api/seller.js';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { askedText } from '../../components/WantButton.jsx';
import { StatusPill } from '../../components/OrderParts.jsx';
import { Button, Card, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { NotificationBell } from '../../layouts/NotificationBell.jsx';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDay } from '../../utils/format.js';
import { PushBanner } from '../../components/PushAlerts.jsx';

const TILES = [
  ['PAID', '🔔', 'New orders'],
  ['PREPARING', '🍳', 'Cooking'],
  ['READY', '🥡', 'Ready'],
];

/** Bulk orders waiting for an answer, so the kitchen sees them first. */
function BulkBanner() {
  const { data: requests } = useQuery(sellerBulkRequestsQuery());
  const waiting = requests?.filter((request) => request.status === 'PENDING').length ?? 0;
  return (
    <Link to="/seller/bulk" viewTransition className={`tap mt-6 flex items-center gap-3 rounded-3xl p-4 shadow-card ${waiting ? 'bg-gold-400 text-wood-900' : 'bg-white'}`}>
      <span className="text-3xl" aria-hidden="true">🍱</span>
      <span className="flex-1 leading-tight">
        <span className="block font-display text-lg font-bold">{waiting ? `${waiting} bulk order ${waiting === 1 ? 'request' : 'requests'} to answer` : 'Bulk orders'}</span>
        <span className="text-sm opacity-80">Customers asking for many plates</span>
      </span>
      <ChevronRight className="size-5" aria-hidden="true" />
    </Link>
  );
}

/** Sold-out food that customers want again. */
function Requests() {
  const { data: listings } = useQuery(requestsQuery());
  if (!listings?.length) return null;
  return (
    <>
      <h2 className="mb-1 mt-8 text-2xl">People are asking for 🙋</h2>
      <p className="mb-3 text-muted">Put it on sale again, and everyone who asked is told at once.</p>
      <Card className="p-0!">
        <ul className="divide-y divide-line">
          {listings.map((listing) => (
            <li key={listing.id} className="flex items-center gap-3 p-3">
              <FoodPhoto image={listing.images[0]} className="size-14 shrink-0 rounded-xl text-2xl!" />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-lg font-semibold">{listing.title}</p>
                <p className="text-sm font-semibold text-leaf-700">{askedText(listing.wantCount)}</p>
              </div>
              <Button to={`/seller/food/new?copy=${listing.id}`} className="min-h-11! shrink-0 px-4! text-base!">Sell again</Button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

export function SellerHomePage() {
  useTitle('My kitchen');
  const { data: kitchen } = useQuery(kitchenQuery());
  const { data, error, isPending, refetch } = useQuery(overviewQuery());
  const days = Object.entries(Object.groupBy(data?.cooking ?? [], (item) => item.preparationDate));
  return (
    <TabPage title={kitchen.profile.kitchenName} action={(
      <div className="flex items-center">
        <Link to="/seller/kitchen" viewTransition aria-label="Kitchen details" className="tap grid size-11 place-items-center rounded-full"><Settings2 aria-hidden="true" /></Link>
        <span className="md:hidden"><NotificationBell /></span>
      </div>
    )}>
      <div className="grid grid-cols-3 gap-3">
        {TILES.map(([status, emoji, label]) => (
          <Link key={status} to={`/seller/orders?status=${status}`} viewTransition className="tap rounded-3xl bg-white p-4 text-center shadow-card">
            <span className="text-3xl" aria-hidden="true">{emoji}</span>
            <span className="block font-display text-3xl font-bold leading-tight">{data ? data.counts[status] ?? 0 : '–'}</span>
            <span className="text-muted">{label}</span>
          </Link>
        ))}
      </div>

      <Button to="/seller/food/new" className="mt-5 w-full"><Plus className="size-5" aria-hidden="true" /> Add food to sell</Button>

      <PushBanner who="seller" className="mt-6" />
      <BulkBanner />
      <Requests />

      <h2 className="mb-3 mt-8 text-2xl">What to cook</h2>
      {isPending && <Skeleton className="h-40 rounded-3xl" />}
      {error && !data && <LoadError error={error} retry={refetch} />}
      {data && !days.length && <Notice emoji="🧘" title="Nothing to cook yet">New orders will be added up here, day by day.</Notice>}
      <div className="flex flex-col gap-4">
        {days.map(([day, items]) => (
          <Card key={day}>
            <h3 className="text-xl">{formatDay(day)}</h3>
            <ul className="mt-1 divide-y divide-line">
              {items.map((item) => (
                <li key={item.listingId + item.status}>
                  <Link to={`/seller/orders?status=${item.status}&listing=${item.listingId}`} viewTransition className="flex items-center gap-3 py-3">
                    <span className="min-w-14 rounded-2xl bg-gold-400 px-2 py-1.5 text-center font-display text-2xl font-bold leading-none">{item.quantity}</span>
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 line-clamp-2 text-lg font-semibold leading-tight">{item.title}</span>
                      <span className="flex items-center gap-2 text-sm text-muted">
                        <StatusPill status={item.status} forSeller /> {item.orders} {item.orders === 1 ? 'order' : 'orders'}
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </TabPage>
  );
}
