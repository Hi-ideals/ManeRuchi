import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { deliveriesQuery } from '../../api/delivery.js';
import { allOf } from '../../api/paged.js';
import { DeliveryPill, Route } from '../../components/DeliveryParts.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { Button, Chip, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDayTime, formatPrice } from '../../utils/format.js';

export function DeliveriesPage() {
  useTitle('My deliveries');
  const [view, setView] = useState('active');
  const query = useInfiniteQuery(deliveriesQuery(view));
  const deliveries = allOf(query, 'deliveries');
  return (
    <TabPage title="My deliveries">
      <div className="mb-4 flex gap-2">
        <Chip selected={view === 'active'} onClick={() => setView('active')}>To do</Chip>
        <Chip selected={view === 'history'} onClick={() => setView('history')}>Finished</Chip>
      </div>
      {query.isPending && <Skeleton className="h-40 rounded-3xl" />}
      {query.isError && !deliveries.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !deliveries.length && (view === 'active'
        ? <Notice emoji="📦" title="Nothing to deliver" action={<Button to="/delivery">See requests</Button>}>Accept a request to get started.</Notice>
        : <Notice emoji="🏁" title="No finished deliveries yet">They are listed here with what you earned.</Notice>)}
      <div className="flex flex-col gap-3">
        {deliveries.map((delivery) => (
          <Link key={delivery.orderId} to={`/delivery/orders/${delivery.orderId}`} viewTransition className="tap rounded-3xl bg-white p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-xl">{formatDayTime(delivery.deliveryDate, delivery.deliveryTime)}</h2>
              <DeliveryPill status={delivery.status} />
            </div>
            <Route pickup={delivery.pickup} drop={delivery.drop} />
            <p className="mt-3 flex justify-between gap-3 border-t border-line pt-3">
              <span className="truncate">{delivery.title} × {delivery.quantity}</span>
              <strong className="font-display">{formatPrice(delivery.earningPaise)}</strong>
            </p>
          </Link>
        ))}
      </div>
      <LoadMore query={query} />
    </TabPage>
  );
}
