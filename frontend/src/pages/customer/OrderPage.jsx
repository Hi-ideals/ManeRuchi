import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { cancelOrder, orderQuery, useChange } from '../../api/mine.js';
import { ReviewCard } from '../../components/ReviewCard.jsx';
import { Address } from '../../components/Address.jsx';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { HelpButton } from '../../components/HelpButton.jsx';
import { PartnerCard, photoOf, PickupCard, Progress, useCountdown } from '../../components/OrderParts.jsx';
import { Bill, Button, Card, ConfirmButton, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { usePay } from '../../hooks/usePay.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { dayTimeInText, formatPrice } from '../../utils/format.js';
import { isPickup, statusOf, stepsOf } from '../../utils/orders.js';

export function OrderPage() {
  const { id } = useParams();
  const { data: order, error, isPending, refetch } = useQuery(orderQuery(id));
  const title = order ? `Order ${order.orderNumber}` : 'Order';
  useTitle(title);
  return (
    <Page title={title} fallback="/orders" width="max-w-5xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !order && ([400, 404].includes(error.status)
        ? <Notice emoji="🧾" title="Order not found" action={<Button to="/orders" variant="dark">My orders</Button>}>It is not in this account.</Notice>
        : <LoadError error={error} retry={refetch} />)}
      {order && <Order order={order} />}
    </Page>
  );
}

function Order({ order }) {
  return (
    <div className="flex flex-col gap-5 md:grid md:grid-cols-[1fr_380px] md:items-start md:gap-8">
      <div className="flex flex-col gap-5">
        <Headline order={order} />
        {order.status === 'DELIVERED' && <ReviewCard order={order} />}
        {order.status === 'PENDING_PAYMENT' && <PayCard order={order} />}
        {order.deliveryCode && <CodeCard code={order.deliveryCode} pickup={isPickup(order)} />}
        {order.pickup && <PickupCard kitchenName={order.seller.kitchenName} place={order.pickup} />}
        {order.deliveryPartner && <PartnerCard partner={order.deliveryPartner} />}
        {stepsOf(order).includes(order.status) && <Card><Progress order={order} /></Card>}
      </div>
      <div className="flex flex-col gap-5">
        <Card>
          <Link to={`/food/${order.food.listingId}`} viewTransition className="flex items-center gap-4">
            <FoodPhoto image={photoOf(order)} className="size-18 shrink-0 rounded-2xl" />
            <span className="min-w-0">
              <span className="line-clamp-2 font-display text-xl font-bold leading-tight">{order.food.title} × {order.quantity}</span>
              <span className="block truncate text-muted">{order.seller.kitchenName}, {order.seller.city}</span>
            </span>
          </Link>
          <div className="mt-4 border-t border-line pt-4">
            <Bill
              lines={[
                [`Food × ${order.quantity}`, formatPrice(order.foodTotalPaise)],
                isPickup(order) ? ['Pickup', 'Free'] : ['Delivery', formatPrice(order.deliveryChargePaise)],
              ]}
              total={[order.paidAt ? 'Paid' : 'Total', formatPrice(order.totalPaise)]}
            />
          </div>
        </Card>
        {order.deliveryAddress && (
          <Card>
            <h2 className="mb-2 text-xl">Delivering to</h2>
            <Address address={order.deliveryAddress} />
          </Card>
        )}
        {isPickup(order) && !order.pickup && (
          <Card className="leading-snug text-muted">🏠 You pick this up at the kitchen. The address appears here once you have paid.</Card>
        )}
        {order.paidAt && <HelpButton orderId={order.id} />}
      </div>
    </div>
  );
}

const refundText = (status) => (status === 'PROCESSED'
  ? 'was sent back to you. Banks can take 5 to 7 days to show it.'
  : 'is on its way back to you.');

function Headline({ order }) {
  const { state } = useLocation();
  const { label, emoji, customer } = statusOf(order);
  const justPaid = state?.justPaid && order.status === 'PAID';
  const isComing = ['PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(order.status);
  return (
    <section className="rounded-3xl bg-wood-800 p-6 text-center text-white" role="status">
      <span className="text-6xl" aria-hidden="true">{emoji}</span>
      <h2 className="mt-2 text-3xl">{justPaid ? 'Yay, your order is confirmed!' : label}</h2>
      <p className="mx-auto mt-1 max-w-sm text-lg leading-snug text-wood-100">{customer}</p>
      {order.cancelReason && <p className="mt-1 text-wood-100">Reason: {order.cancelReason}</p>}
      {isComing && (
        <p className="mt-3 inline-block rounded-full bg-gold-400 px-4 py-1 font-display text-lg font-bold text-wood-900">
          {isPickup(order) ? 'Pick up' : 'Arrives'} {dayTimeInText(order.deliveryDate, order.deliveryTime)}
        </p>
      )}
      {order.refund && (
        <p className="mt-3 text-wood-100">
          <strong className="text-gold-400">{formatPrice(order.refund.amountPaise)}</strong> {refundText(order.refund.status)}
        </p>
      )}
    </section>
  );
}

function PayCard({ order }) {
  const left = useCountdown(order.payBefore);
  const { pay, busy } = usePay();
  const cancel = useChange(cancelOrder, 'Order cancelled');
  const waiting = busy || cancel.isPending;
  if (!left) return <Card className="text-center text-muted">The time to pay is over. Checking if a payment came in…</Card>;
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <p className="text-lg">Reserved for you for <strong className="font-display text-2xl tabular-nums text-clay-600">{left}</strong></p>
      <Button className="w-full" busy={busy} disabled={waiting} onClick={() => pay(order)}>Pay {formatPrice(order.totalPaise)}</Button>
      <ConfirmButton disabled={waiting} confirm="Tap again to cancel it" onConfirm={() => cancel.mutate(order.id)}>Cancel this order</ConfirmButton>
    </Card>
  );
}

const CodeCard = ({ code, pickup }) => (
  <section className="rounded-3xl border-2 border-dashed border-gold-500 bg-gold-100 p-5 text-center">
    <h2 className="text-lg">Your {pickup ? 'pickup' : 'delivery'} code 🔑</h2>
    <p className="my-1 font-display text-5xl font-bold tracking-[0.25em] [text-indent:0.25em]">{code}</p>
    <p className="leading-snug">
      {pickup ? 'Show it at the kitchen when you collect your food.' : 'Tell it to the delivery partner only when the food is in your hands.'}
    </p>
  </section>
);
