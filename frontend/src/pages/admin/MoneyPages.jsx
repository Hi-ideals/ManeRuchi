import { useInfiniteQuery } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { listQuery, recordPayout, retryRefund } from '../../api/admin.js';
import { useChange, useRefreshMine } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { AdminList, ListTools, Two } from '../../components/admin.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { Sheet } from '../../components/Sheet.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Chip, Field, FormError, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useForm } from '../../hooks/useForm.js';
import { useSheet } from '../../hooks/useSheet.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatMoment, formatPrice } from '../../utils/format.js';

const METHOD = { UPI: 'UPI', BANK: 'Bank transfer' };

export function PayoutsPage() {
  useTitle('Payouts');
  const [{ show }, change] = useFilters('show');
  return (
    <TabPage title="Payouts" width="max-w-6xl">
      <ListTools options={[['', 'To pay'], ['SENT', 'Already sent']]} value={show} onChoose={(next) => change({ show: next })} />
      {show === 'SENT' ? <Sent /> : <Due />}
    </TabPage>
  );
}

const Sent = () => (
  <AdminList name="payouts" params={{}} empty="Nothing sent yet" columns={[
    { label: 'Paid to', width: 'minmax(0,1.3fr)', render: (payout) => <Two top={payout.fullName} bottom={payout.role === 'DELIVERY' ? 'Delivery partner' : 'Seller'} /> },
    { label: 'Amount', width: '110px', render: (payout) => <strong>{formatPrice(payout.amountPaise)}</strong> },
    {
      label: 'Account',
      width: 'minmax(0,1.4fr)',
      render: ({ paidTo, method }) => <Two top={paidTo.upiId ?? `${paidTo.accountNumber}, ${paidTo.ifsc}`} bottom={METHOD[method]} />,
    },
    { label: 'Reference', width: 'minmax(0,1.2fr)', render: (payout) => <Two top={payout.reference} bottom={payout.note} /> },
    { label: 'Recorded', render: (payout) => <Two top={formatMoment(payout.paidAt)} bottom={payout.paidBy} /> },
  ]} />
);

function Due() {
  const query = useInfiniteQuery(listQuery('payouts/due', {}));
  const due = allOf(query, 'due');
  const sheet = useSheet('payout');
  const [chosen, setChosen] = useState(null);
  if (query.isPending) return <Skeleton className="h-60 rounded-3xl" />;
  if (query.isError && !due.length) return <LoadError error={query.error} retry={query.refetch} />;
  if (!due.length) return <Notice emoji="✅" title="Everyone is paid">Earnings appear here when orders are delivered.</Notice>;
  return (
    <>
      <p className="mb-4 text-lg">Together <strong className="font-display text-2xl">{formatPrice(query.data.pages[0].totalDuePaise)}</strong>. Send the money from your bank or UPI app first, then record it here.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {due.map((person) => <Person key={person.userId} person={person} onPay={() => { setChosen(person); sheet.open(); }} />)}
      </div>
      <LoadMore query={query} />
      <Sheet isOpen={sheet.isOpen && Boolean(chosen)} onClose={sheet.close} title={`Record a payment to ${chosen?.fullName}`}>
        {sheet.isOpen && chosen && <PayoutForm person={chosen} onDone={sheet.close} />}
      </Sheet>
    </>
  );
}

function Person({ person, onPay }) {
  const { account } = person;
  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl">{person.fullName}</h2>
          <p className="text-muted">{person.kitchenName ?? 'Delivery partner'} · {person.phone}</p>
        </div>
        <p className="font-display text-2xl font-bold">{formatPrice(person.amountPaise)}</p>
      </div>
      <div className="my-4 flex-1 rounded-2xl bg-wood-50 p-3">
        {account ? (
          <dl className="flex flex-col gap-1">
            <Detail label="Name" value={account.holderName} />
            <Detail label="UPI ID" value={account.upiId} />
            <Detail label="Account" value={account.accountNumber} />
            <Detail label="IFSC" value={account.ifsc} />
          </dl>
        ) : <p className="font-medium text-clay-600">No account details yet. Ask them to add a bank account or UPI ID in their app.</p>}
      </div>
      <Button variant="dark" disabled={!account} onClick={onPay}>I have paid them</Button>
    </Card>
  );
}

function Detail({ label, value }) {
  if (!value) return null;
  const copy = () => navigator.clipboard.writeText(value).then(() => showToast(`${label} copied`), () => showToast('Copying did not work on this device.'));
  return (
    <div className="flex items-center gap-2">
      <dt className="w-18 shrink-0 text-sm text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 break-all font-semibold">{value}</dd>
      <button type="button" aria-label={`Copy ${label}`} onClick={copy} className="tap grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-wood-100"><Copy className="size-4" aria-hidden="true" /></button>
    </div>
  );
}

function PayoutForm({ person, onDone }) {
  const refresh = useRefreshMine();
  const { account } = person;
  const methods = [account.upiId && 'UPI', account.accountNumber && 'BANK'].filter(Boolean);
  const form = useForm({ method: methods[0], reference: '', note: '' }, async (values) => {
    await recordPayout({ ...values, userId: person.userId, earningIds: person.earningIds, amountPaise: person.amountPaise });
    await refresh();
    showToast(`${formatPrice(person.amountPaise)} recorded ✅`);
    onDone();
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <p className="rounded-2xl bg-gold-100 p-4 text-center">Amount sent <strong className="block font-display text-3xl">{formatPrice(person.amountPaise)}</strong></p>
      <FormError>{form.message}</FormError>
      <div className="flex gap-2" role="group" aria-label="How did you pay?">
        {methods.map((method) => <Chip key={method} selected={form.values.method === method} onClick={() => form.set('method', method)}>{METHOD[method]}</Chip>)}
      </div>
      <Field label="Transaction number" autoComplete="off" hint="From your bank or UPI app. They will see it too." {...form.field('reference')} />
      <Field label="Note (optional)" maxLength={500} {...form.field('note')} />
      <Button type="submit" busy={form.busy}>Record this payment</Button>
    </form>
  );
}

export function PaymentsPage() {
  useTitle('Payments');
  const [{ q, status }, change] = useFilters('q', 'status');
  return (
    <TabPage title="Payments" width="max-w-6xl">
      <ListTools search={q} onSearch={(next) => change({ q: next })} placeholder="Order number, customer or Razorpay ID"
        options={[['', 'All'], ['CAPTURED', 'Paid'], ['FAILED', 'Failed']]} value={status} onChoose={(next) => change({ status: next })} />
      <AdminList name="payments" params={{ q, status }} to={(payment) => `/admin/orders/${payment.orderId}`} columns={[
        { label: 'Order', render: (payment) => <Two top={payment.orderNumber} bottom={payment.customerName} /> },
        { label: 'Amount', width: '110px', render: (payment) => <strong>{formatPrice(payment.amountPaise)}</strong> },
        { label: 'Razorpay', width: 'minmax(0,1.4fr)', render: (payment) => <Two top={payment.razorpayPaymentId} bottom={payment.errorDescription ?? payment.method} /> },
        { label: 'When', render: (payment) => formatMoment(payment.createdAt) },
        {
          label: 'State',
          width: 'minmax(0,1.2fr)',
          render: (payment) => (
            <Two top={<Pill tone={payment.status === 'CAPTURED' ? 'done' : 'urgent'}>{payment.status === 'CAPTURED' ? 'Paid' : 'Failed'}</Pill>}
              bottom={payment.refundPaise && `${formatPrice(payment.refundPaise)} refunded`} />
          ),
        },
      ]} />
    </TabPage>
  );
}

const REFUND = { QUEUED: ['Waiting', 'open'], PENDING: ['On its way', 'open'], PROCESSED: ['Done', 'done'], FAILED: ['Failed', 'urgent'] };

export function RefundsPage() {
  useTitle('Refunds');
  const [{ status }, change] = useFilters('status');
  const retry = useChange(retryRefund, 'Sent again');
  return (
    <TabPage title="Refunds" width="max-w-6xl">
      <ListTools options={[['', 'All'], ...Object.entries(REFUND).map(([value, [label]]) => [value, label])]} value={status} onChoose={(next) => change({ status: next })} />
      <AdminList name="refunds" params={{ status }} empty="No refunds" columns={[
        { label: 'Order', render: (refund) => <Two top={refund.orderNumber} bottom={refund.customerName} /> },
        { label: 'Amount', width: '110px', render: (refund) => <strong>{formatPrice(refund.amountPaise)}</strong> },
        { label: 'Why', width: 'minmax(0,1.5fr)', render: (refund) => <Two top={refund.reason} bottom={refund.lastError && `Problem: ${refund.lastError}`} /> },
        { label: 'When', render: (refund) => formatMoment(refund.createdAt) },
        { label: 'State', width: '110px', render: (refund) => <Pill tone={REFUND[refund.status][1]}>{REFUND[refund.status][0]}</Pill> },
        {
          label: 'Action',
          width: '120px',
          render: (refund) => (['QUEUED', 'FAILED'].includes(refund.status)
            ? <Button variant="outline" className="min-h-11! px-3! text-base!" disabled={retry.isPending} onClick={() => retry.mutate(refund.id)}>Try again</Button>
            : '–'),
        },
      ]} />
    </TabPage>
  );
}
