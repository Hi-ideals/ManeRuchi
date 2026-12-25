import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BULK_STATUS, acceptBulk, declineBulk, lastMinuteBefore, onDay, sellerBulkRequestsQuery } from '../../api/bulk.js';
import { useChange } from '../../api/mine.js';
import { Sheet } from '../../components/Sheet.jsx';
import { Button, Card, Field, FormError, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { dayInText, formatDay, formatMoment, formatPrice } from '../../utils/format.js';

/** Requests from customers for many plates. The kitchen answers each with a price, or says no. */
export function SellerBulkPage() {
  useTitle('Bulk orders');
  const { data: requests, error, refetch } = useQuery({ ...sellerBulkRequestsQuery(), refetchInterval: 60_000 });
  const [answering, setAnswering] = useState(null);
  const sheet = useSheet('bulk-answer');
  const open = (request, action) => { setAnswering({ request, action }); sheet.open(); };
  return (
    <Page title="Bulk orders" fallback="/seller" width="max-w-2xl">
      <p className="-mt-2 mb-5 text-muted">Customers ask for many plates for a day. Say yes with your price per plate, and they pay before you cook.</p>
      {error && !requests && <LoadError error={error} retry={refetch} />}
      {!requests && !error && <Skeleton className="h-60 rounded-3xl" />}
      {requests && !requests.length && <Notice emoji="🍱" title="No bulk requests yet">When a customer asks for 5 or more plates, it shows up here.</Notice>}
      <div className="flex flex-col gap-4">
        {requests?.map((request) => (
          <Card key={request.id} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xl leading-tight">{request.title} × {request.quantity}</h2>
                <p className="text-muted">{request.customerName} · {request.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'} {onDay(dayInText(request.deliveryDate))}</p>
              </div>
              <Pill tone={BULK_STATUS[request.status][0]}>{request.status === 'PENDING' ? '⏳ Answer this' : BULK_STATUS[request.status][1]}</Pill>
            </div>
            {request.note && <p className="rounded-2xl bg-wood-50 px-3 py-2">“{request.note}”</p>}
            {request.status === 'PENDING' && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => open(request, 'accept')}>Accept with a price</Button>
                <Button variant="outline" onClick={() => open(request, 'decline')}>Decline</Button>
              </div>
            )}
            {request.status === 'ACCEPTED' && (
              <p className="text-sm">
                You offered <strong>{formatPrice(request.unitPricePaise)}</strong> a plate ({formatPrice(request.foodTotalPaise)} in all).
                Waiting for the customer to pay, by {formatMoment(lastMinuteBefore(request.payBefore))}.
              </p>
            )}
            {request.status === 'ORDERED' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">Paid. It is in your orders: cook it for {formatDay(request.deliveryDate)}.</p>
                <Button variant="outline" to="/seller/orders">Open orders</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title={answering?.action === 'accept' ? 'Your price 💰' : 'Decline this request?'}>
        {sheet.isOpen && answering && (answering.action === 'accept'
          ? <AcceptForm request={answering.request} onDone={sheet.close} />
          : <DeclineForm request={answering.request} onDone={sheet.close} />)}
      </Sheet>
    </Page>
  );
}

const toPaise = (rupees) => Math.round(Number(rupees) * 100);

function AcceptForm({ request, onDone }) {
  const accept = useChange((body) => acceptBulk(request.id, body), 'Offer sent to the customer 🎉');
  const form = useForm({ price: '', message: '' }, async ({ price, message }) => {
    await accept.mutateAsync({ unitPricePaise: toPaise(price), message });
    onDone();
  });
  const total = toPaise(form.values.price) * request.quantity;
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <p className="text-lg">{request.title} × {request.quantity} for {formatDay(request.deliveryDate)}</p>
      <FormError>{form.message}</FormError>
      <Field label="Price for one plate (₹)" inputMode="decimal" placeholder="60" {...form.field('price')} error={form.error('unitPricePaise')}
        onChange={(event) => form.set('price', event.target.value.replace(/[^\d.]/g, ''), 'unitPricePaise')} />
      {total > 0 && <p className="rounded-2xl bg-leaf-50 px-4 py-3 text-leaf-700">The customer pays <strong>{formatPrice(total)}</strong> for {request.quantity} plates, plus delivery.</p>}
      <Field label="Message to the customer (optional)" maxLength={300} placeholder="Happy to cook for your party!" {...form.field('message')} />
      <Button type="submit" busy={form.busy}>Send offer</Button>
    </form>
  );
}

function DeclineForm({ request, onDone }) {
  const decline = useChange((reason) => declineBulk(request.id, reason), 'Request declined');
  const form = useForm({ reason: '' }, async ({ reason }) => {
    await decline.mutateAsync(reason);
    onDone();
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label="Reason (optional)" maxLength={300} placeholder="We are closed that day" hint="The customer reads this." {...form.field('reason')} />
      <Button type="submit" variant="dark" busy={form.busy}>Decline</Button>
    </form>
  );
}
