import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Phone, X } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { withQuery } from '../../api/client.js';
import { useChange, useRefreshMine } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { handOver, ownListingQuery, sellerOrderQuery, sellerOrdersQuery, setAllOrders, setOrderStatus } from '../../api/seller.js';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { HelpButton } from '../../components/HelpButton.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { OrderRow, PartnerCard, photoOf, Progress } from '../../components/OrderParts.jsx';
import { showToast } from '../../components/toast.jsx';
import { Bill, Button, Card, Chip, FormError, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { dayFromNow, dayTimeInText, formatDay, formatDayTime, formatPrice } from '../../utils/format.js';
import { isPickup, ORDER_STATUS, statusOf, stepsOf } from '../../utils/orders.js';

/** The only two steps a seller makes. */
const NEXT = {
  PAID: { to: 'PREPARING', action: 'Start cooking', done: 'Cooking started 🍳' },
  PREPARING: { to: 'READY', action: 'Food is ready', done: 'Marked as ready 🥡' },
};
const FILTERS = [['', 'All'], ...['PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']
  .map((status) => [status, status === 'PAID' ? 'New' : ORDER_STATUS[status].label])];

export function SellerOrdersPage() {
  useTitle('Orders');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const status = params.get('status') ?? '';
  const listing = params.get('listing') ?? '';
  const query = useInfiniteQuery(sellerOrdersQuery({ status, listingId: listing }));
  const food = useQuery({ ...ownListingQuery(listing), enabled: Boolean(listing) });
  const orders = allOf(query, 'orders');
  const total = query.data?.pages[0].total ?? 0;
  const show = (changes) => navigate(withQuery('/seller/orders', { status, listing, ...changes }), { replace: true });
  const next = listing && NEXT[status];
  const moveAll = useChange(setAllOrders, next?.done);
  return (
    <TabPage title="Orders">
      <div className="scroll-row -mx-4 mb-4 scroll-px-4 gap-2 px-4 md:mx-0 md:px-0">
        {FILTERS.map(([value, label]) => <Chip key={label} selected={status === value} onClick={() => show({ status: value })}>{label}</Chip>)}
      </div>
      {listing && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Chip selected onClick={() => show({ listing: '' })} aria-label="Show the orders of all food">
            <span className="max-w-60 truncate">{food.data?.title ?? 'One food'}</span> <X className="size-4" aria-hidden="true" />
          </Chip>
          {next && total > 1 && (
            <Button busy={moveAll.isPending} onClick={() => moveAll.mutate({ listingId: listing, from: status, to: next.to })}>
              {next.action}: all {total}
            </Button>
          )}
        </div>
      )}
      {query.isPending && <Skeleton className="h-30 rounded-3xl" />}
      {query.isError && !orders.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !orders.length && (
        <Notice emoji="📭" title="No orders here">{status || listing ? 'Try another filter.' : 'Put food on sale, and orders will show up here.'}</Notice>
      )}
      <div className="flex flex-col gap-3">
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} to={`/seller/orders/${order.id}`} amount={formatPrice(order.earningPaise)}
            note={`${isPickup(order) ? 'Pickup' : 'Delivery'} ${formatDayTime(order.deliveryDate, order.deliveryTime)} · ${order.customer.name}`} forSeller />
        ))}
      </div>
      <LoadMore query={query} />
    </TabPage>
  );
}

/** At the kitchen, the customer's code proves they are the one who paid. */
function HandOver({ order }) {
  const refresh = useRefreshMine();
  const form = useForm({ code: '' }, async ({ code }) => {
    await handOver(order.id, code);
    showToast('Handed over 🎉');
    await refresh();
  });
  if (order.deliveryDate > dayFromNow(0)) {
    return <p className="mt-4 rounded-2xl bg-wood-50 p-3">The customer collects it {dayTimeInText(order.deliveryDate, order.deliveryTime)}. Their code completes the order.</p>;
  }
  const { code } = form.values;
  return (
    <form {...form.formProps} className="mt-4 rounded-2xl border-2 border-dashed border-gold-500 bg-gold-100 p-4">
      <label htmlFor="pickup-code" className="font-display text-lg font-bold">Customer’s code 🔑</label>
      <input id="pickup-code" name="code" inputMode="numeric" autoComplete="off" maxLength={4} value={code}
        onChange={(event) => form.set('code', event.target.value.replace(/\D/g, ''))}
        className="my-3 block h-16 w-full rounded-2xl border-2 border-line bg-white text-center font-display text-4xl font-bold tracking-[0.4em] [text-indent:0.4em] outline-none focus:border-wood-600" />
      <FormError>{form.message || form.error('code')}</FormError>
      <Button type="submit" className="mt-3 w-full" busy={form.busy} disabled={form.busy || code.length < 4}>Food collected</Button>
    </form>
  );
}

export function SellerOrderPage() {
  const { id } = useParams();
  const { data: order, error, isPending, refetch } = useQuery(sellerOrderQuery(id));
  const title = order ? `Order ${order.orderNumber}` : 'Order';
  useTitle(title);
  return (
    <Page title={title} fallback="/seller/orders" width="max-w-5xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !order && <LoadError error={error} retry={refetch} />}
      {order && <Order order={order} />}
    </Page>
  );
}

function Order({ order }) {
  const { label, emoji, seller } = statusOf(order);
  const next = NEXT[order.status];
  const move = useChange(() => setOrderStatus(order.id, next.to), next?.done);
  return (
    <div className="flex flex-col gap-5 md:grid md:grid-cols-[1fr_380px] md:items-start md:gap-8">
      <div className="flex flex-col gap-5">
        <Card className="text-center">
          <span className="text-5xl" aria-hidden="true">{emoji}</span>
          <h2 className="mt-1 text-2xl">{order.status === 'PAID' ? 'New order' : label}</h2>
          <p className="text-lg leading-snug text-muted">{seller}</p>
          {order.cancelReason && <p className="text-muted">Reason: {order.cancelReason}</p>}
          {next && <Button className="mt-4 w-full" busy={move.isPending} onClick={() => move.mutate()}>{next.action}</Button>}
          {isPickup(order) && order.status === 'READY' && <HandOver order={order} />}
        </Card>
        {order.customer.phone && (
          <Card className="flex items-center justify-between gap-4">
            <p className="leading-tight"><span className="text-sm text-muted">Picks it up</span><strong className="block text-lg">{order.customer.name}</strong></p>
            <a href={`tel:+91${order.customer.phone}`} className="tap flex min-h-12 items-center gap-2 rounded-2xl bg-leaf-600 px-5 font-display text-lg font-semibold text-white">
              <Phone className="size-5" aria-hidden="true" /> Call
            </a>
          </Card>
        )}
        {order.deliveryPartner && <PartnerCard partner={order.deliveryPartner} />}
        {stepsOf(order).includes(order.status) && <Card><Progress order={order} /></Card>}
      </div>
      <div className="flex flex-col gap-5">
        <Card>
          <div className="flex items-center gap-4">
            <FoodPhoto image={photoOf(order)} className="size-18 shrink-0 rounded-2xl" />
            <div className="min-w-0">
              <p className="line-clamp-2 font-display text-xl font-bold leading-tight">{order.food.title} × {order.quantity}</p>
              <p className="truncate text-muted">For {order.customer.name}</p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 rounded-2xl bg-wood-50 p-3 text-center">
            <div><dt className="text-sm text-muted">Cook</dt><dd className="font-semibold">{formatDay(order.preparationDate)}</dd></div>
            <div><dt className="text-sm text-muted">{isPickup(order) ? 'Pickup' : 'Delivery'}</dt><dd className="font-semibold">{formatDayTime(order.deliveryDate, order.deliveryTime)}</dd></div>
          </dl>
        </Card>
        <Card>
          <Bill
            lines={[
              [`Food × ${order.quantity}`, formatPrice(order.foodTotalPaise)],
              ['Commission', `− ${formatPrice(order.commissionPaise)}`],
            ]}
            total={['You earn', formatPrice(order.earningPaise)]}
          />
        </Card>
        <HelpButton orderId={order.id} />
      </div>
    </div>
  );
}
