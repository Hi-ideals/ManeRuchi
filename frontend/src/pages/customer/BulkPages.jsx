import { useQuery } from '@tanstack/react-query';
import { PackagePlus } from 'lucide-react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { BULK_STATUS, askForBulk, cancelBulk, lastMinuteBefore, myBulkRequestsQuery, onDay } from '../../api/bulk.js';
import { useChange, useRefreshMine } from '../../api/mine.js';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Chip, ConfirmButton, Field, FormError, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { dayFromNow, dayInText, formatMoment, formatPrice } from '../../utils/format.js';

const QUICK = [10, 20, 30, 50];

/** Asks a kitchen for many plates. Opened from a food page or a kitchen page. */
export function BulkRequestPage() {
  useTitle('Bulk order');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const refresh = useRefreshMine();
  const sellerId = params.get('seller');
  const kitchen = params.get('kitchen') ?? 'the kitchen';
  const form = useForm(
    { title: params.get('title') ?? '', quantity: '20', deliveryDate: dayFromNow(1), fulfilment: 'DELIVERY', note: '' },
    async (values) => {
      await askForBulk({
        sellerId, ...(params.get('listing') && { listingId: params.get('listing') }),
        ...values, quantity: Number(values.quantity) || 0,
      });
      await refresh();
      showToast(`Sent to ${kitchen}. We tell you when they answer 🔔`);
      navigate('/bulk', { replace: true });
    },
  );
  if (!sellerId) return <Navigate to="/kitchens" replace />;
  return (
    <Page title="Bulk order" width="max-w-xl">
      <div className="mb-5 rounded-3xl bg-gold-100 p-5">
        <p className="text-4xl" aria-hidden="true">🍱</p>
        <h2 className="mt-1 text-2xl">Ask {kitchen} for a big order</h2>
        <p className="mt-1 leading-snug">For a party, a function or the office. The kitchen answers with a price per plate, then you pay and it is cooked for your day.</p>
      </div>
      <form {...form.formProps} className="flex flex-col gap-4">
        <FormError>{form.message}</FormError>
        <Field label="Which food?" placeholder="Veg Pulao" {...form.field('title')} />
        <div>
          <Field label="How many plates?" type="number" inputMode="numeric" min={5} max={500} {...form.field('quantity')}
            hint="At least 5 plates." />
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK.map((count) => (
              <Chip key={count} selected={Number(form.values.quantity) === count} onClick={() => form.set('quantity', String(count))}>{count} plates</Chip>
            ))}
          </div>
        </div>
        <Field label="For which day?" type="date" min={dayFromNow(1)} max={dayFromNow(30)} {...form.field('deliveryDate')}
          hint="Tomorrow or later, so the kitchen has time to cook." />
        <fieldset>
          <legend className="mb-1.5 font-semibold">Delivery or pickup?</legend>
          <div className="grid grid-cols-2 gap-3">
            {[['DELIVERY', '🛵', 'Delivery'], ['PICKUP', '🏠', 'Pickup']].map(([value, emoji, label]) => (
              <label key={value} className="tap flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-line py-3 font-semibold has-checked:border-wood-700 has-checked:bg-wood-50">
                <input type="radio" name="fulfilment" className="sr-only" checked={form.values.fulfilment === value} onChange={() => form.set('fulfilment', value)} />
                <span aria-hidden="true">{emoji}</span> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Anything the kitchen should know? (optional)" multiline rows={3} maxLength={500}
          placeholder="Birthday party, less spicy, packed separately…" {...form.field('note')} />
        <Button type="submit" busy={form.busy} className="mt-1 min-h-14 text-xl">
          {!form.busy && <PackagePlus className="size-5" aria-hidden="true" />} Send request
        </Button>
      </form>
    </Page>
  );
}

/** The customer's bulk requests and the kitchens' answers. An accepted one can be paid here. */
export function MyBulkRequestsPage() {
  useTitle('Bulk orders');
  const { data: requests, error, refetch } = useQuery({ ...myBulkRequestsQuery(), refetchInterval: 60_000 });
  return (
    <Page title="Bulk orders" fallback="/orders" width="max-w-2xl">
      {error && !requests && <LoadError error={error} retry={refetch} />}
      {!requests && !error && <Skeleton className="h-60 rounded-3xl" />}
      {requests && !requests.length && (
        <Notice emoji="🍱" title="No bulk orders yet" action={<Button to="/kitchens" variant="dark">Find a kitchen</Button>}>
          Need many plates for a party? Open a kitchen or a food and tap “Bulk order”.
        </Notice>
      )}
      <div className="flex flex-col gap-4">
        {requests?.map((request) => <BulkCard key={request.id} request={request} />)}
      </div>
    </Page>
  );
}

function BulkCard({ request }) {
  const cancel = useChange(() => cancelBulk(request.id), 'Request cancelled');
  const [tone, label] = BULK_STATUS[request.status];
  const checkout = `/checkout/${request.offerListingId}?quantity=${request.quantity}&bulk=${request.id}`;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl leading-tight">{request.title} × {request.quantity}</h2>
          <p className="text-muted">{request.kitchen.name} · {request.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'} {onDay(dayInText(request.deliveryDate))}</p>
        </div>
        <Pill tone={tone}>{label}</Pill>
      </div>
      {request.note && <p className="rounded-2xl bg-wood-50 px-3 py-2 text-sm">“{request.note}”</p>}
      {request.status === 'ACCEPTED' && (
        <div className="rounded-2xl bg-leaf-50 p-4">
          <p className="text-lg"><strong>{formatPrice(request.unitPricePaise)}</strong> a plate · <strong>{formatPrice(request.foodTotalPaise)}</strong> for {request.quantity}</p>
          {request.sellerNote && <p className="mt-1 text-sm">“{request.sellerNote}”</p>}
          <p className="mt-1 text-sm text-muted">Pay by {formatMoment(lastMinuteBefore(request.payBefore))} to confirm it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button to={checkout}>Pay and confirm</Button>
            <ConfirmButton busy={cancel.isPending} confirm="Tap again to cancel" onConfirm={() => cancel.mutate()}>Cancel</ConfirmButton>
          </div>
        </div>
      )}
      {request.status === 'PENDING' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">Sent {formatMoment(request.createdAt)}. The kitchen answers with a price.</p>
          <ConfirmButton busy={cancel.isPending} confirm="Tap again to cancel" onConfirm={() => cancel.mutate()}>Cancel request</ConfirmButton>
        </div>
      )}
      {request.status === 'DECLINED' && <p className="text-muted">{request.sellerNote ? `“${request.sellerNote}”` : 'The kitchen cannot take this order.'}</p>}
      {request.status === 'ORDERED' && <Button variant="outline" to="/orders" className="self-start">See it in your orders</Button>}
    </Card>
  );
}
