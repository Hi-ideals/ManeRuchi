import { useInfiniteQuery } from '@tanstack/react-query';
import { ordersQuery } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { LoadMore } from '../../components/LoadMore.jsx';
import { OrderRow } from '../../components/OrderParts.jsx';
import { Button, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatDay, formatPrice } from '../../utils/format.js';
import { ORDER_STATUS } from '../../utils/orders.js';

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
              <OrderRow key={order.id} order={order} to={`/orders/${order.id}`} amount={formatPrice(order.totalPaise)}
                note={`${order.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'} ${formatDay(order.deliveryDate)} · ${order.seller.kitchenName}`} />
            ))}
          </div>
        </section>
      ))}
      <LoadMore query={query} />
    </TabPage>
  );
}
