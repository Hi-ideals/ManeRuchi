import { useQuery } from '@tanstack/react-query';
import { Navigation, Phone } from 'lucide-react';
import { useParams } from 'react-router';
import { deliver, deliveryQuery, pickUp } from '../../api/delivery.js';
import { useChange, useRefreshMine } from '../../api/mine.js';
import { Route } from '../../components/DeliveryParts.jsx';
import { HelpButton } from '../../components/HelpButton.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, ConfirmButton, FormError, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { dayFromNow, dayTimeInText, formatPrice, formatTime } from '../../utils/format.js';

export function DeliveryPage() {
  const { id } = useParams();
  const { data: delivery, error, isPending, refetch } = useQuery(deliveryQuery(id));
  const title = delivery ? `Order ${delivery.orderNumber}` : 'Delivery';
  useTitle(title);
  return (
    <Page title={title} fallback="/delivery/mine" width="max-w-xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !delivery && (error.status === 404
        ? <Notice emoji="↩️" title="Not on your list" action={<Button to="/delivery/mine" variant="dark">My deliveries</Button>}>This delivery belongs to someone else now.</Notice>
        : <LoadError error={error} retry={refetch} />)}
      {delivery && <Delivery delivery={delivery} />}
    </Page>
  );
}

function Delivery({ delivery }) {
  const isOpen = ['ACCEPTED', 'PICKED_UP'].includes(delivery.status);
  const hasFood = delivery.status === 'PICKED_UP';
  const { pickup, drop } = delivery;
  const places = [
    <Place key="pickup" emoji="🍲" title="Pick up from" name={pickup.kitchenName} phone={pickup.phone} isNext={!hasFood}
      lines={[pickup.address, `${pickup.city} ${pickup.pincode}`]} />,
    <Place key="drop" emoji="🏠" title="Deliver to" name={drop.recipientName} phone={drop.phone} isNext={hasFood}
      lines={[drop.line1, drop.landmark && `Near: ${drop.landmark}`, `${drop.city} ${drop.pincode}`]} />,
  ];
  return (
    <div className="flex flex-col gap-5">
      <Headline delivery={delivery} />
      {delivery.status === 'ACCEPTED' && <PickUp delivery={delivery} />}
      {hasFood && <HandOver delivery={delivery} />}
      {isOpen ? (hasFood ? places.reverse() : places) : <Card><Route pickup={pickup} drop={drop} /></Card>}
      <Card className="flex items-center justify-between gap-4">
        <p className="text-lg leading-snug">{delivery.title} × {delivery.quantity}</p>
        <p className="text-right leading-tight"><span className="text-sm text-muted">You earn</span>
          <strong className="block font-display text-2xl text-leaf-700">{formatPrice(delivery.earningPaise)}</strong></p>
      </Card>
      <HelpButton orderId={delivery.orderId} />
    </div>
  );
}

function headline({ status, orderStatus, deliveryDate, deliveryTime }) {
  const by = deliveryTime ? ` Deliver by ${formatTime(deliveryTime)}.` : '';
  if (status === 'DELIVERED') return ['🎉', 'Delivered', 'Well done! The money is added to your earnings.'];
  if (status === 'CANCELLED') return ['🚫', 'Cancelled', 'This order was cancelled. There is nothing to do.'];
  if (status === 'PICKED_UP') return ['🛵', 'Take it to the customer', `Ask for their 4-digit code when you hand over the food.${by}`];
  if (deliveryDate > dayFromNow(0)) return ['📅', `Deliver ${dayTimeInText(deliveryDate, deliveryTime)}`, 'You can plan your way already.'];
  if (orderStatus !== 'READY') return ['🍳', 'Still cooking', `You will hear as soon as the food is ready.${by}`];
  return ['🥡', 'Ready to pick up', `The food is packed and waiting at the kitchen.${by}`];
}

function Headline({ delivery }) {
  const [emoji, title, text] = headline(delivery);
  return (
    <section role="status" className="rounded-3xl bg-wood-800 p-6 text-center text-white">
      <span className="text-5xl" aria-hidden="true">{emoji}</span>
      <h2 className="mt-1 text-3xl">{title}</h2>
      <p className="text-lg leading-snug text-wood-100">{text}</p>
    </section>
  );
}

function Place({ emoji, title, name, phone, lines, isNext }) {
  const address = lines.filter(Boolean);
  const map = `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: address.filter((line) => !line.startsWith('Near: ')).join(', ') })}`;
  const button = 'tap flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-display text-lg font-semibold';
  return (
    <Card className={isNext ? 'ring-2 ring-gold-400' : ''}>
      <p className="text-muted"><span aria-hidden="true">{emoji}</span> {title}</p>
      <h2 className="text-2xl">{name}</h2>
      {address.map((line) => <p key={line} className="text-lg leading-snug">{line}</p>)}
      <div className="mt-4 flex gap-3">
        <a href={`tel:+91${phone}`} className={`${button} bg-leaf-600 text-white`}><Phone className="size-5" aria-hidden="true" /> Call</a>
        <a href={map} target="_blank" rel="noreferrer" className={`${button} bg-wood-100 text-wood-800`}><Navigation className="size-5" aria-hidden="true" /> Map</a>
      </div>
    </Card>
  );
}

function PickUp({ delivery }) {
  const change = useChange(pickUp, 'On your way! 🛵');
  if (delivery.orderStatus !== 'READY' || delivery.deliveryDate > dayFromNow(0)) return null;
  return (
    <ConfirmButton variant="primary" className="w-full text-wood-900!" busy={change.isPending}
      confirm="Tap again if you have the food" onConfirm={() => change.mutate(delivery.orderId)}>I have the food</ConfirmButton>
  );
}

function HandOver({ delivery }) {
  const refresh = useRefreshMine();
  const form = useForm({ code: '' }, async ({ code }) => {
    await deliver(delivery.orderId, code);
    showToast(`${formatPrice(delivery.earningPaise)} earned 🎉`);
    await refresh();
  });
  const { code } = form.values;
  return (
    <form {...form.formProps} className="rounded-3xl border-2 border-dashed border-gold-500 bg-gold-100 p-5 text-center">
      <label htmlFor="code" className="font-display text-xl font-bold">Customer’s code 🔑</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="off" maxLength={4} value={code}
        onChange={(event) => form.set('code', event.target.value.replace(/\D/g, ''))}
        className="my-3 block h-18 w-full rounded-2xl border-2 border-line bg-white text-center font-display text-4xl font-bold tracking-[0.4em] [text-indent:0.4em] outline-none focus:border-wood-600" />
      <FormError>{form.message || form.error('code')}</FormError>
      <Button type="submit" className="mt-3 w-full" busy={form.busy} disabled={form.busy || code.length < 4}>Food handed over</Button>
    </form>
  );
}
