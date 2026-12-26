import { useQuery } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { addressesQuery, placeOrder, quoteQuery } from '../../api/mine.js';
import { bulkRequestQuery } from '../../api/bulk.js';
import { listingQuery } from '../../api/queries.js';
import { Address, addressEmoji } from '../../components/Address.jsx';
import { AddressForm } from '../../components/AddressForm.jsx';
import { FoodPhoto } from '../../components/FoodCard.jsx';
import { QuantityPicker } from '../../components/QuantityPicker.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Bill, Button, Card, FormError, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { usePay } from '../../hooks/usePay.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { dayInText, dayTimeInText, formatPrice } from '../../utils/format.js';

export function CheckoutPage() {
  useTitle('Checkout');
  const { id } = useParams();
  // A kitchen's offer for a bulk request is private, so it comes with its request.
  const bulkId = useSearchParams()[0].get('bulk');
  const listing = useQuery(bulkId
    ? { ...bulkRequestQuery(bulkId), select: (data) => data.offer }
    : listingQuery(id));
  const addresses = useQuery(addressesQuery());
  const failed = [listing, addresses].find((query) => query.error && !query.data);
  return (
    <Page title="Checkout" fallback={bulkId ? '/bulk' : `/food/${id}`} width="max-w-5xl">
      {failed && <LoadError error={failed.error} retry={failed.refetch} />}
      {!failed && (listing.data && addresses.data
        ? <Checkout listing={listing.data} addresses={addresses.data} isBulk={Boolean(bulkId)} />
        : <Skeleton className="h-96 rounded-3xl" />)}
    </Page>
  );
}

function Checkout({ listing, addresses, isBulk }) {
  const [params, setParams] = useSearchParams();
  const sheet = useSheet('address');
  const { pay, busy: paying } = usePay();
  const [placing, setPlacing] = useState(false);
  const [problem, setProblem] = useState('');
  const [chosen, setChosen] = useState(null);
  const address = addresses.find((item) => item.id === chosen) ?? addresses[0];
  // Delivery first when it is offered, because that is what most people want.
  const [fulfilment, setFulfilment] = useState(listing.offersDelivery ? 'DELIVERY' : 'PICKUP');
  const isPickup = fulfilment === 'PICKUP';
  const isReady = isPickup || Boolean(address);

  const most = Math.max(1, listing.quantityAvailable);
  const quantity = Math.min(most, Math.max(1, Math.trunc(Number(params.get('quantity'))) || 1));
  const setQuantity = (next) => {
    setProblem('');
    setParams((current) => {
      const changed = new URLSearchParams(current);
      changed.set('quantity', next);
      return changed;
    }, { replace: true, preventScrollReset: true });
  };
  const quote = useQuery(quoteQuery({
    listingId: listing.id, quantity, fulfilment, ...(!isPickup && address && { addressId: address.id }),
  }));

  // One key per checkout, so sending the same order twice cannot create two.
  const checkout = useRef({});
  const submit = async () => {
    const { totalPaise } = quote.data;
    const details = `${quantity} ${fulfilment} ${isPickup ? '' : address.id} ${totalPaise}`;
    if (checkout.current.details !== details) checkout.current = { details, key: crypto.randomUUID() };
    setPlacing(true);
    setProblem('');
    try {
      const order = await placeOrder(checkout.current.key, {
        listingId: listing.id, quantity, fulfilment, expectedTotalPaise: totalPaise,
        ...(!isPickup && { addressId: address.id }),
      });
      await pay(order);
    } catch (error) {
      setProblem(error.message);
      quote.refetch();
    } finally {
      setPlacing(false);
    }
  };

  const busy = placing || paying;
  // Taking the last portion makes the food sold out, which must not interrupt its own payment.
  if (!listing.isOrderable && !busy) {
    return (
      <Notice emoji="⌛" title="Too late for this one" action={<Button to="/browse" variant="dark">See other food</Button>}>
        {listing.quantityAvailable > 0 ? 'Orders for this food have closed.' : 'This food is sold out.'}
      </Notice>
    );
  }
  const message = problem || (!busy && quote.error?.message);
  const bill = quote.isError ? null : quote.data;
  return (
    <div className="pb-28 md:grid md:grid-cols-[1fr_380px] md:items-start md:gap-8 md:pb-0">
      <div className="flex flex-col gap-5">
        <Card className="flex gap-4">
          <FoodPhoto image={listing.images[0]} className="size-24 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-xl">{listing.title}</h2>
            <p className="truncate text-muted">{listing.seller.kitchenName}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-semibold">{formatPrice(listing.pricePaise)} each</span>
              {isBulk
                ? <span className="rounded-xl bg-gold-100 px-3 py-1 font-semibold">🍱 {quantity} plates</span>
                : <QuantityPicker value={quantity} max={most} onChange={setQuantity} />}
            </div>
          </div>
        </Card>

        {listing.offersDelivery && listing.offersPickup && (
          <Card>
            <h2 className="mb-3 text-xl">How do you want it?</h2>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Delivery or pickup">
              {[['DELIVERY', '🛵', 'Delivery', 'To your door'], ['PICKUP', '🏠', 'Pickup', 'No delivery charge']].map(([value, emoji, label, note]) => (
                <label key={value} className="tap flex cursor-pointer flex-col items-center rounded-2xl border-2 border-line p-3 text-center has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-clay-500">
                  <input type="radio" name="fulfilment" value={value} className="sr-only" checked={fulfilment === value}
                    onChange={() => { setFulfilment(value); setProblem(''); }} />
                  <span className="text-3xl" aria-hidden="true">{emoji}</span>
                  <span className="font-display text-lg font-bold">{label}</span>
                  <span className="text-sm text-muted">{note}</span>
                </label>
              ))}
            </div>
          </Card>
        )}

        <p className="flex items-center gap-3 rounded-3xl bg-gold-100 px-5 py-4 text-lg leading-snug">
          <span className="text-3xl" aria-hidden="true">{isPickup ? '🏠' : '🛵'}</span>
          <span>Cooked {dayInText(listing.preparationDate)}, {isPickup ? 'ready to pick up' : 'delivered'} <strong>{dayTimeInText(listing.deliveryDate, listing.deliveryTime)}</strong></span>
        </p>

        {isPickup && (
          <Card>
            <h2 className="text-xl">Pick up from</h2>
            <p className="mt-1 text-lg font-semibold">{listing.seller.kitchenName}, {listing.seller.city}</p>
            <p className="mt-1 leading-snug text-muted">You get the exact address and the cook’s phone number right after paying. Show your 4-digit code when you collect the food.</p>
          </Card>
        )}

        {!isPickup && <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-xl">Deliver to</h2>
            <Button variant="quiet" className="px-3! text-base!" onClick={sheet.open}><Plus className="size-5" aria-hidden="true" /> Add</Button>
          </div>
          {!addresses.length && <p className="mt-1 text-muted">Add the address where you want the food.</p>}
          <div className="mt-2 flex flex-col gap-2" role="radiogroup" aria-label="Address">
            {addresses.map((item) => (
              <label key={item.id} className="tap flex cursor-pointer gap-3 rounded-2xl border-2 border-line p-3.5 has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-clay-500">
                <input type="radio" name="address" className="mt-1 size-5 shrink-0 accent-wood-800" checked={item.id === address.id}
                  onChange={() => { setChosen(item.id); setProblem(''); }} />
                <Address address={item} />
                <span className="ml-auto text-2xl" aria-hidden="true">{addressEmoji(item.label)}</span>
              </label>
            ))}
          </div>
        </Card>}
      </div>

      <Card className="mt-5 md:sticky md:top-24 md:mt-0">
        <h2 className="mb-3 text-xl">Your bill</h2>
        {quote.isPending && <Skeleton className="h-24" />}
        {bill && (
          <Bill
            lines={[
              [`Food × ${bill.quantity}`, formatPrice(bill.foodTotalPaise)],
              isPickup ? ['Pickup', 'Free'] : ['Delivery', formatPrice(bill.deliveryChargePaise)],
            ]}
            total={['To pay', formatPrice(bill.totalPaise)]}
          />
        )}
        {message && <div className="mt-3"><FormError>{message}</FormError></div>}
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-white shadow-bar md:static md:mt-5 md:shadow-none">
          <div className="p-4 md:p-0">
            {isReady ? (
              <Button className="w-full" busy={busy} disabled={busy || !bill || quote.isFetching} onClick={submit}>
                {bill ? `Pay ${formatPrice(bill.totalPaise)}` : 'Pay'}
              </Button>
            ) : <Button className="w-full" onClick={sheet.open}>Add an address</Button>}
            <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-muted">
              <ShieldCheck className="size-4 text-leaf-600" aria-hidden="true" /> Paid safely through Razorpay
            </p>
          </div>
        </div>
      </Card>

      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="New address 📍">
        {sheet.isOpen && <AddressForm onSaved={(saved) => { setChosen(saved.id); setProblem(''); sheet.close(); }} />}
      </Sheet>
    </div>
  );
}
