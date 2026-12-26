import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { actOnOrder, listQuery, orderQuery } from '../../api/admin.js';
import { useChange } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { Address } from '../../components/Address.jsx';
import { AdminList, ListTools, onlyRupees, ReasonForm, toPaise, Two } from '../../components/admin.jsx';
import { DeliveryPill } from '../../components/DeliveryParts.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { StatusPill } from '../../components/OrderParts.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { Bill, Button, Card, Field, FormError, LoadError, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useForm } from '../../hooks/useForm.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { formatDay, formatDayTime, formatMoment, formatPrice } from '../../utils/format.js';
import { ORDER_STATUS, VEHICLES } from '../../utils/orders.js';

/** Two filters need attention and are not a status of their own. */
const SPECIAL = { UNASSIGNED: { unassigned: true }, OVERDUE: { overdue: true } };
const OPTIONS = [
  ['', 'All'], ['UNASSIGNED', '📣 No partner'], ['OVERDUE', '⏰ Late'],
  ...Object.entries(ORDER_STATUS).map(([status, { label }]) => [status, label]),
];

export function AdminOrdersPage() {
  useTitle('Orders');
  const [{ q, show, day }, change] = useFilters('q', 'show', 'day');
  return (
    <TabPage title="Orders" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Order number, dish, customer or kitchen"
        options={OPTIONS} value={show} onChoose={(next) => change({ show: next })} />
      <label className="mb-4 flex items-center gap-3 font-semibold">
        Delivery on
        <input type="date" value={day} onChange={(event) => change({ day: event.target.value })}
          className="h-11 rounded-xl border-2 border-line bg-white px-3 outline-none focus:border-wood-600" />
      </label>
      <AdminList name="orders" params={{ q, deliveryDate: day, ...(SPECIAL[show] ?? { status: show }) }} to={(order) => `/admin/orders/${order.id}`} columns={[
        { label: 'Order', width: 'minmax(0,1.7fr)', render: (order) => <Two top={`${order.title} × ${order.quantity}`} bottom={order.orderNumber} /> },
        { label: 'Customer', render: (order) => order.customerName },
        { label: 'Kitchen', render: (order) => order.kitchenName },
        {
          label: 'Delivery',
          render: (order) => (order.fulfilment === 'PICKUP'
            ? <Two top={formatDayTime(order.deliveryDate, order.deliveryTime)} bottom="🏠 Pickup" />
            : <Two top={formatDayTime(order.deliveryDate, order.deliveryTime)} bottom={order.partnerName ?? (order.deliveryStatus === 'OPEN' ? 'No partner yet' : '')} />),
        },
        { label: 'Total', width: '80px', render: (order) => formatPrice(order.totalPaise) },
        { label: 'Status', width: '140px', render: (order) => <StatusPill status={order.status} pickup={order.fulfilment === 'PICKUP'} /> },
      ]} />
    </TabPage>
  );
}

export function AdminOrderPage() {
  const { id } = useParams();
  const { data: order, error, isPending, refetch } = useQuery(orderQuery(id));
  const title = order ? `Order ${order.orderNumber}` : 'Order';
  useTitle(title);
  return (
    <Page title={title} fallback="/admin/orders" width="max-w-6xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !order && <LoadError error={error} retry={refetch} />}
      {order && <Order order={order} />}
    </Page>
  );
}

function Order({ order }) {
  const { delivery } = order;
  const foodPaise = order.unitPricePaise * order.quantity;
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[1fr_360px] lg:items-start">
      <div className="flex flex-col gap-5">
        <Card>
          <div className="flex flex-wrap gap-2">
            <StatusPill status={order.status} pickup={order.fulfilment === 'PICKUP'} />
            {delivery && <DeliveryPill status={delivery.status} />}
            {order.fulfilment === 'PICKUP' && <Pill>🏠 Pickup at the kitchen</Pill>}
          </div>
          <h2 className="mt-2 text-2xl">{order.title} × {order.quantity}</h2>
          <p className="text-lg text-muted">Cook {formatDay(order.preparationDate)}, deliver {formatDayTime(order.deliveryDate, order.deliveryTime)}</p>
          {order.cancelReason && <p className="mt-2">Cancelled: {order.cancelReason}</p>}
          {delivery?.wrongCodes > 0 && <p className="mt-2 font-semibold text-clay-600">{delivery.wrongCodes} wrong delivery codes were entered.</p>}
          {order.wrongPickupCodes > 0 && <p className="mt-2 font-semibold text-clay-600">{order.wrongPickupCodes} wrong pickup codes were entered.</p>}
          {(delivery?.completedNote || order.completedNote) && <p className="mt-2">Completed without the code: {delivery?.completedNote ?? order.completedNote}</p>}
          <Actions order={order} />
        </Card>
        {order.complaints.map((complaint) => (
          <Link key={complaint.id} to={`/admin/complaints/${complaint.id}`} className="flex items-center justify-between rounded-3xl bg-white p-5 shadow-card">
            <span className="text-lg font-semibold">💬 Complaint of {formatMoment(complaint.createdAt)}</span>
            <Pill tone={complaint.status === 'OPEN' ? 'urgent' : 'done'}>{complaint.status === 'OPEN' ? 'Open' : 'Solved'}</Pill>
          </Link>
        ))}
        <div className="grid gap-5 md:grid-cols-2">
          <Person title="Customer" person={order.customer}>
            {order.deliveryAddress ? <Address address={order.deliveryAddress} /> : <p className="text-muted">Picks it up at the kitchen</p>}
          </Person>
          <Person title="Kitchen" person={order.seller}><p className="font-semibold">{order.kitchenName}</p><p className="text-muted">{order.pickupAddress}</p></Person>
          {delivery?.partner && <Person title="Delivery partner" person={delivery.partner} />}
        </div>
        <History order={order} />
      </div>
      <div className="flex flex-col gap-5">
        <Card>
          <Bill
            lines={[
              [`Food × ${order.quantity}`, formatPrice(foodPaise)],
              order.fulfilment === 'PICKUP' ? ['Pickup', 'Free'] : ['Delivery', formatPrice(order.deliveryChargePaise)],
            ]}
            total={['Customer pays', formatPrice(order.totalPaise)]}
          />
          <div className="mt-4 border-t border-line pt-4 text-muted">
            <Bill lines={[
              ['Your commission', formatPrice(order.commissionPaise)],
              ['Seller gets', formatPrice(foodPaise - order.commissionPaise)],
              ['Partner gets', formatPrice(order.deliveryChargePaise)],
            ]} />
          </div>
        </Card>
        <Payments payments={order.payments} />
      </div>
    </div>
  );
}

const Person = ({ title, person, children }) => (
  <Card>
    <p className="text-sm text-muted">{title}</p>
    <Link to={`/admin/users/${person.id}`} className="font-display text-xl font-bold underline-offset-4 hover:underline">{person.name}</Link>
    <p className="mb-2"><a href={`tel:+91${person.phone}`} className="font-semibold underline underline-offset-4">{person.phone}</a></p>
    {children}
  </Card>
);

const REFUND = { QUEUED: 'waiting to be sent', PENDING: 'on its way', PROCESSED: 'done', FAILED: 'failed' };
const Payments = ({ payments }) => payments.length > 0 && (
  <Card>
    <h2 className="mb-2 text-xl">Payments</h2>
    <ul className="flex flex-col gap-3">
      {payments.map((payment) => (
        <li key={payment.id} className="leading-snug">
          <p className="flex justify-between gap-3 font-semibold">
            <span>{formatPrice(payment.amountPaise)} {payment.method && `by ${payment.method}`}</span>
            <Pill tone={payment.status === 'CAPTURED' ? 'done' : 'urgent'}>{payment.status === 'CAPTURED' ? 'Paid' : 'Failed'}</Pill>
          </p>
          <p className="break-all text-sm text-muted">{payment.razorpayPaymentId} · {formatMoment(payment.createdAt)}</p>
          {payment.errorDescription && <p className="text-sm text-muted">{payment.errorDescription}</p>}
          {payment.refund && (
            <p className="mt-1 rounded-xl bg-wood-50 px-3 py-2 text-sm">
              Refund of {formatPrice(payment.refund.amountPaise)}: {REFUND[payment.refund.status]}. {payment.refund.reason}
            </p>
          )}
        </li>
      ))}
    </ul>
  </Card>
);

const EVENTS = { ACCEPTED: 'accepted the delivery', ASSIGNED: 'was given the delivery', REMOVED: 'was taken off the delivery' };
function History({ order }) {
  const entries = [
    ...order.timeline.map(({ status, changedBy, at }) => ({ at, text: status === 'PENDING_PAYMENT' ? 'Order placed' : ORDER_STATUS[status].label, by: changedBy })),
    ...order.deliveryEvents.map(({ event, partner, changedBy, note, at }) => ({ at, text: `${partner} ${EVENTS[event]}`, by: changedBy, note })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));
  return (
    <Card>
      <h2 className="mb-3 text-xl">History</h2>
      <ol className="flex flex-col gap-3 border-l-2 border-line pl-4">
        {entries.map((entry, index) => (
          <li key={index} className="leading-snug">
            <span className="font-semibold">{entry.text}</span>
            <span className="block text-sm text-muted">{formatMoment(entry.at)} · {entry.by ?? 'automatic'}{entry.note && ` · ${entry.note}`}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** What an admin can do, depending on how far the order is. The backend has the last word. */
function actionsFor({ status, delivery, payments, fulfilment }) {
  const isOver = ['DELIVERED', 'CANCELLED', 'EXPIRED'].includes(status);
  const canRefund = status === 'DELIVERED' && payments.some((payment) => payment.status === 'CAPTURED' && !payment.refund);
  const hasDelivery = ['OPEN', 'ACCEPTED', 'PICKED_UP'].includes(delivery?.status);
  return [
    hasDelivery && ['assign', delivery.partner ? 'Change partner' : 'Choose a partner', delivery.partner ? 'outline' : 'primary'],
    delivery?.status === 'ACCEPTED' && ['reopen', 'Offer to everyone again', 'outline'],
    (status === 'OUT_FOR_DELIVERY' || (fulfilment === 'PICKUP' && status === 'READY')) && ['complete', 'Complete without code', 'outline'],
    canRefund && ['refund', 'Refund', 'outline'],
    !isOver && ['cancel', 'Cancel order', 'quiet'],
  ].filter(Boolean);
}

const REASONS = {
  reopen: ['Offer it to everyone again?', 'The partner is taken off and told. Everyone online in the area gets a new request.', 'Offer again'],
  complete: ['Complete without the code?', 'Only do this when you are sure the customer has the food. The seller, and the partner if there is one, are then owed their money.', 'Mark as delivered'],
  cancel: ['Cancel this order?', 'Everyone involved is told. If it was paid, the customer gets all the money back. This cannot be undone.', 'Cancel the order'],
};

function Actions({ order }) {
  const sheet = useSheet('order-action');
  const [action, setAction] = useState(null);
  const change = useChange((body) => actOnOrder(order.id, action, body), 'Done ✅');
  const actions = actionsFor(order);
  if (!actions.length) return null;
  const submit = async (body) => {
    await change.mutateAsync(body);
    sheet.close();
  };
  const title = { assign: 'Who should deliver it? 🛵', refund: 'Refund the customer' }[action] ?? REASONS[action]?.[0];
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {actions.map(([name, label, variant]) => (
          <Button key={name} variant={variant} className={name === 'cancel' ? 'text-clay-600!' : ''} onClick={() => { setAction(name); sheet.open(); }}>{label}</Button>
        ))}
      </div>
      <Sheet isOpen={sheet.isOpen && Boolean(action)} onClose={sheet.close} title={title}>
        {sheet.isOpen && action === 'assign' && <AssignForm currentId={order.delivery.partner?.id} onSubmit={submit} />}
        {sheet.isOpen && action === 'refund' && <RefundForm order={order} onSubmit={submit} />}
        {sheet.isOpen && REASONS[action] && (
          <>
            <p className="mb-4 leading-snug">{REASONS[action][1]}</p>
            <ReasonForm submitLabel={REASONS[action][2]} onSubmit={(reason) => submit({ reason })} />
          </>
        )}
      </Sheet>
    </>
  );
}

function AssignForm({ currentId, onSubmit }) {
  const [q, setQ] = useState('');
  const query = useInfiniteQuery(listQuery('delivery-partners', { status: 'APPROVED', q }));
  const partners = allOf(query, 'partners').filter(({ id, status }) => id !== currentId && status === 'ACTIVE');
  const form = useForm({ partnerId: '', reason: 'Chosen by the admin' }, onSubmit);
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <SearchBox value={q} onSearch={setQ} />
      <div className="flex max-h-72 flex-col gap-2 overflow-y-auto p-1" role="radiogroup" aria-label="Delivery partner">
        {query.isPending && <Skeleton className="h-16" />}
        {query.isSuccess && !partners.length && <p className="text-muted">No approved partner found.</p>}
        {partners.map((partner) => (
          <label key={partner.id} className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-line p-3 has-checked:border-wood-700 has-checked:bg-wood-50">
            <input type="radio" name="partnerId" className="size-5 accent-wood-800" checked={form.values.partnerId === partner.id} onChange={() => form.set('partnerId', partner.id)} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate font-semibold">{VEHICLES[partner.vehicleType]} {partner.fullName}</span>
              <span className="text-sm text-muted">{partner.pincode} · {partner.activeDeliveries} deliveries now</span>
            </span>
            {partner.isOnline && <Pill tone="done">Online</Pill>}
          </label>
        ))}
        <LoadMore query={query} />
      </div>
      <Field label="Reason" maxLength={500} {...form.field('reason')} />
      <Button type="submit" busy={form.busy} disabled={form.busy || !form.values.partnerId}>Give them this delivery</Button>
    </form>
  );
}

/** A plain input here, because a search form cannot sit inside another form. */
const SearchBox = ({ value, onSearch }) => (
  <Field label="Find a partner" placeholder="Name, phone or PIN code" value={value} onChange={(event) => onSearch(event.target.value)}
    onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
);

function RefundForm({ order, onSubmit }) {
  const form = useForm({ amount: String(order.totalPaise / 100), deduction: '0', reason: '' }, ({ amount, deduction, reason }) =>
    onSubmit({ amountPaise: toPaise(amount), sellerDeductionPaise: toPaise(deduction), reason }));
  const rupees = (name, errorName) => ({
    ...form.field(name),
    inputMode: 'decimal',
    error: form.error(errorName),
    onChange: (event) => form.set(name, onlyRupees(event.target.value), errorName),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label="Give back to the customer (₹)" hint={`They paid ${formatPrice(order.totalPaise)}. An order can be refunded only once.`} {...rupees('amount', 'amountPaise')} />
      <Field label="Take from the seller’s earning (₹)" hint="Leave 0 if it was not the seller’s fault. Only possible while the seller is not paid yet." {...rupees('deduction', 'sellerDeductionPaise')} />
      <Field label="Why?" multiline maxLength={500} {...form.field('reason')} />
      <Button type="submit" busy={form.busy}>Send the refund</Button>
    </form>
  );
}
