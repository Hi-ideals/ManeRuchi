import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { ordersQuery } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { LoadMore } from '../../components/LoadMore.jsx';
import { OrderRow } from '../../components/OrderParts.jsx';
import { Button, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDayTime, formatPrice } from '../../utils/format.js';
import { ORDER_STATUS } from '../../utils/orders.js';
import { Stars } from '../../components/Stars.jsx';
import { PushBanner } from '../../components/PushAlerts.jsx';

/** Finished food: the stars given, or a nudge to give some. */
const rateBadge = (order) => {
  if (order.status !== 'DELIVERED') return null;
  if (order.review) return <Stars value={order.review.rating} className="size-3.5" />;
  return <span className="rounded-full bg-gold-400 px-2.5 py-0.5 text-sm font-bold text-wood-900">⭐ Rate it</span>;
};

const isOpen = (order) => ['open', 'urgent'].includes(ORDER_STATUS[order.status].tone);

export function OrdersPage() {
  useTitle('My orders');
  const query = useInfiniteQuery(ordersQuery());
  const orders = allOf(query, 'orders');
  const groups = [
    ['Coming up', orders.filter(isOpen)],
    ['Earlier', orders.filter((order) => !isOpen(order))],
  ];
  return (
    <TabPage title="My orders">
      <PushBanner who="customer" className="mb-5" />
      <Link to="/bulk" viewTransition className="tap mb-5 flex items-center gap-3 rounded-3xl bg-white p-4 shadow-card">
        <span className="text-3xl" aria-hidden="true">🍱</span>
        <span className="flex-1 leading-tight"><span className="block font-display text-lg font-bold">Bulk orders</span><span className="text-sm text-muted">Your requests for many plates, and the kitchens' answers</span></span>
        <ChevronRight className="size-5 text-muted" aria-hidden="true" />
      </Link>
      {query.isPending && <Skeleton className="h-30 rounded-3xl" />}
      {query.isError && !orders.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !orders.length && (
        <Notice emoji="🍱" title="Nothing ordered yet" action={<Button to="/browse">Find something tasty</Button>}>
          Order today, and it will show up here until it reaches your door.
        </Notice>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="mb-7">
          <h2 className="mb-3 text-xl">{title}</h2>
          <div className="flex flex-col gap-3">
            {list.map((order) => (
              <OrderRow key={order.id} order={order} to={`/orders/${order.id}`} amount={formatPrice(order.totalPaise)} badge={rateBadge(order)}
                note={`${order.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'} ${formatDayTime(order.deliveryDate, order.deliveryTime)} · ${order.seller.kitchenName}`} />
            ))}
          </div>
        </section>
      ))}
      <LoadMore query={query} />
    </TabPage>
  );
}
