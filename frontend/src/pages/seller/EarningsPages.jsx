import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Landmark } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useRefreshMine } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { accountQuery, earningsQuery, payoutsQuery, saveAccount } from '../../api/seller.js';
import { LoadMore } from '../../components/LoadMore.jsx';
import { PasswordField } from '../../components/PasswordField.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Chip, Field, FormError, LoadError, Notice, Pill, Skeleton } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { useArea } from '../../context/AuthContext.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { Page, TabPage } from '../../layouts/Page.jsx';
import { formatMoment, formatPrice } from '../../utils/format.js';

/** Sellers and delivery partners share these pages. Only their addresses differ. */
const usePaths = () => {
  const area = useArea() || '/seller';
  return { earnings: `${area}/earnings`, account: area === '/seller' ? '/seller/account' : `${area}/payout-account` };
};

export function EarningsPage() {
  useTitle('Earnings');
  const [tab, setTab] = useState('earnings');
  const earnings = useInfiniteQuery(earningsQuery());
  const summary = earnings.data?.pages[0];
  return (
    <TabPage title="Earnings">
      {earnings.isPending && <Skeleton className="h-60 rounded-3xl" />}
      {earnings.isError && !summary && <LoadError error={earnings.error} retry={earnings.refetch} />}
      {summary && (
        <>
          <section className="rounded-3xl bg-wood-800 p-6 text-white">
            <p className="text-lg text-wood-100">Coming to you</p>
            <p className="font-display text-5xl font-bold text-gold-400">{formatPrice(summary.duePaise)}</p>
            <p className="mt-1 text-wood-100">Already sent: {formatPrice(summary.paidPaise)}</p>
          </section>
          <AccountCard />
          <div className="my-5 flex gap-2">
            <Chip selected={tab === 'earnings'} onClick={() => setTab('earnings')}>From orders</Chip>
            <Chip selected={tab === 'payouts'} onClick={() => setTab('payouts')}>Sent to you</Chip>
          </div>
          {tab === 'earnings' ? <Earnings query={earnings} /> : <Payouts />}
        </>
      )}
    </TabPage>
  );
}

function AccountCard() {
  const { data: account, isSuccess } = useQuery(accountQuery());
  const paths = usePaths();
  if (!isSuccess) return null;
  return (
    <Card className="mt-4 flex items-center gap-4">
      <span className="grid size-13 shrink-0 place-items-center rounded-full bg-gold-100 text-wood-800"><Landmark aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-display text-lg font-bold">{account ? account.holderName : 'Where should we send it?'}</p>
        <p className="truncate text-muted">
          {account ? [account.accountNumber, account.upiId].filter(Boolean).join(' · ') : 'Add your bank account or UPI ID.'}
        </p>
      </div>
      <Button to={paths.account} variant={account ? 'quiet' : 'primary'} className="px-4!">{account ? 'Change' : 'Add'}</Button>
    </Card>
  );
}

const LIST = 'divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-card';

function Earnings({ query }) {
  const earnings = allOf(query, 'earnings');
  if (!earnings.length) return <Notice emoji="🌱" title="Your first earning is coming">It is added as soon as an order is delivered.</Notice>;
  return (
    <>
      <ul className={LIST}>
        {earnings.map((earning) => (
          <li key={earning.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold leading-tight">{earning.title}</p>
              <p className="text-sm text-muted">
                {earning.orderNumber}
                {earning.commissionPaise > 0 && ` · ${formatPrice(earning.grossPaise)} − ${formatPrice(earning.commissionPaise)} commission`}
                {earning.deductionPaise > 0 && ` − ${formatPrice(earning.deductionPaise)} refunded`}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="font-display text-xl font-bold leading-none">{formatPrice(earning.netPaise)}</span>
              <Pill tone={earning.isPaid ? 'done' : 'open'}>{earning.isPaid ? 'Sent' : 'Coming'}</Pill>
            </div>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}

function Payouts() {
  const query = useInfiniteQuery(payoutsQuery());
  const payouts = allOf(query, 'payouts');
  if (query.isPending) return <Skeleton className="h-30 rounded-3xl" />;
  if (query.isError && !payouts.length) return <LoadError error={query.error} retry={query.refetch} />;
  if (!payouts.length) return <Notice emoji="💰" title="Nothing sent yet">You will see every transfer here with its reference number.</Notice>;
  return (
    <>
      <ul className={LIST}>
        {payouts.map((payout) => (
          <li key={payout.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold leading-tight">{payout.method === 'UPI' ? 'UPI' : 'Bank transfer'}</p>
              <p className="break-all text-sm text-muted">{formatMoment(payout.paidAt)} · Ref. {payout.reference}</p>
              {payout.note && <p className="text-sm text-muted">{payout.note}</p>}
            </div>
            <span className="font-display text-xl font-bold">{formatPrice(payout.amountPaise)}</span>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </>
  );
}

export function AccountDetailsPage() {
  useTitle('Payout account');
  const paths = usePaths();
  const { data: account, isPending, error, refetch } = useQuery(accountQuery());
  return (
    <Page title="Payout account" fallback={paths.earnings} width="max-w-xl">
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && account === undefined && <LoadError error={error} retry={refetch} />}
      {account !== undefined && <AccountForm account={account} />}
    </Page>
  );
}

function AccountForm({ account }) {
  const navigate = useNavigate();
  const paths = usePaths();
  const refresh = useRefreshMine();
  const form = useForm(
    { holderName: account?.holderName ?? '', accountNumber: '', ifsc: '', upiId: account?.upiId ?? '', currentPassword: '' },
    async (values) => {
      // The backend treats a missing field as "not given", but an empty one as wrong.
      await saveAccount(Object.fromEntries(Object.entries(values).filter(([name, value]) => value.trim() || name === 'currentPassword' || name === 'holderName')));
      await refresh();
      showToast('Payout account saved ✅');
      navigate(paths.earnings, { replace: true, viewTransition: true });
    },
  );
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <p className="text-lg leading-snug text-muted">
        Give a bank account, a UPI ID, or both. Our team sends your earnings there.
        {account?.accountNumber && ` Saved now: ${account.accountNumber}. Enter the bank details again to keep them.`}
      </p>
      <FormError>{form.message}</FormError>
      <Field label="Name on the account" autoComplete="name" {...form.field('holderName')} />
      <Field label="UPI ID" placeholder="name@bank" autoCapitalize="none" spellCheck={false} {...form.field('upiId')} />
      <Field label="Bank account number" inputMode="numeric" autoComplete="off" {...form.field('accountNumber')} />
      <Field label="IFSC code" autoCapitalize="characters" autoComplete="off" placeholder="SBIN0001234" {...form.field('ifsc')} />
      <PasswordField label="Your Mane Ruchi password" autoComplete="current-password" hint="So that nobody else can change where your money goes." {...form.field('currentPassword')} />
      <Button type="submit" busy={form.busy}>Save account</Button>
    </form>
  );
}
