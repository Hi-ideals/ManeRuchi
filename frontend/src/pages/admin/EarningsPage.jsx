import { useQuery } from '@tanstack/react-query';
import { Bike, ChefHat, Landmark } from 'lucide-react';
import { Link } from 'react-router';
import { earningsQuery } from '../../api/admin.js';
import { StatTile } from '../../components/admin.jsx';
import { Card, Chip, Field, LoadError, Pill, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { count, dayFromNow, formatPrice } from '../../utils/format.js';

const today = () => dayFromNow(0);
const RANGES = [
  ['All time', () => ({ from: '', to: '' })],
  ['Today', () => ({ from: today(), to: today() })],
  ['7 days', () => ({ from: dayFromNow(-6), to: today() })],
  ['30 days', () => ({ from: dayFromNow(-29), to: today() })],
  ['This month', () => ({ from: `${today().slice(0, 7)}-01`, to: today() })],
  ['This year', () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() })],
];

/**
 * Where the money of completed orders went: the platform's commission, and what kitchens and
 * delivery partners earned, how much of it is paid out and how much is still to pay.
 */
export function EarningsPage() {
  useTitle('Earnings');
  const [filters, change] = useFilters('from', 'to');
  const range = filters.from && filters.to ? { from: filters.from, to: filters.to } : {};
  const { data, error, isPending, isFetching, refetch } = useQuery({ ...earningsQuery(range), placeholderData: (previous) => previous });
  const problem = error && Object.values(error.fields ?? {})[0];
  return (
    <TabPage title="Earnings" width="max-w-6xl">
      <p className="-mt-2 mb-4 text-muted">Counted when an order is completed: delivered, or picked up from the kitchen.</p>
      <div className="mb-6 flex flex-col gap-3">
        <div className="scroll-row -mx-4 scroll-px-4 gap-2 px-4 md:mx-0 md:flex-wrap md:px-0">
          {RANGES.map(([label, get]) => {
            const { from, to } = get();
            return <Chip key={label} selected={from === (filters.from ?? '') && to === (filters.to ?? '')} onClick={() => change({ from, to })}>{label}</Chip>;
          })}
        </div>
        <div className="grid max-w-md grid-cols-2 gap-3">
          <Field label="From" type="date" value={filters.from ?? ''} max={today()} onChange={(event) => change({ from: event.target.value, to: filters.to || today() })} />
          <Field label="To" type="date" value={filters.to ?? ''} max={today()} onChange={(event) => change({ to: event.target.value, from: filters.from || event.target.value })} />
        </div>
        {problem && <p role="alert" className="font-medium text-clay-600">{problem}</p>}
      </div>
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !problem && !data && <LoadError error={error} retry={refetch} />}
      {data && !problem && (
        <div className={`flex flex-col gap-6 transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
          <Overview summary={data.summary} />
          <SellersTable sellers={data.sellers} />
          <PartnersTable partners={data.partners} />
        </div>
      )}
    </TabPage>
  );
}

function Overview({ summary }) {
  const share = summary.foodSalesPaise ? Math.round((summary.commissionPaise / summary.foodSalesPaise) * 1000) / 10 : 0;
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-3xl bg-wood-800 p-5 text-white shadow-card">
          <Heading Icon={Landmark} tone="bg-gold-400 text-wood-900">Platform commission</Heading>
          <p className="mt-3 font-display text-4xl font-bold">{formatPrice(summary.commissionPaise)}</p>
          <p className="mt-1 text-wood-100">{share}% of {formatPrice(summary.foodSalesPaise)} food sales</p>
          {summary.deductionsPaise > 0 && (
            <p className="mt-2 text-sm text-wood-100">+ {formatPrice(summary.deductionsPaise)} held back from sellers for refunds</p>
          )}
        </section>
        <Earned Icon={ChefHat} title="Sellers earned" earned={summary.sellersEarnedPaise} paid={summary.sellersPaidPaise} due={summary.sellersDuePaise} />
        <Earned Icon={Bike} title="Delivery partners earned" earned={summary.partnersEarnedPaise} paid={summary.partnersPaidPaise} due={summary.partnersDuePaise} />
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Orders completed" value={summary.orders} />
        <StatTile label="Money collected" value={formatPrice(summary.collectedPaise)} note="food and delivery" />
        <StatTile label="Food sales" value={formatPrice(summary.foodSalesPaise)} />
        <StatTile label="Delivery charges" value={formatPrice(summary.deliveryChargesPaise)} note="all go to the partners" />
      </dl>
    </>
  );
}

const Heading = ({ Icon, tone, children }) => (
  <h2 className="flex items-center gap-2.5 text-lg">
    <span className={`grid size-9 place-items-center rounded-full ${tone}`}><Icon className="size-5" aria-hidden="true" /></span>
    {children}
  </h2>
);

/** What a group earned, with how much of it is already paid out. */
function Earned({ Icon, title, earned, paid, due }) {
  const paidShare = earned ? Math.round((paid / earned) * 100) : 0;
  return (
    <section className="rounded-3xl bg-white p-5 shadow-card">
      <Heading Icon={Icon} tone="bg-wood-100 text-wood-800">{title}</Heading>
      <p className="mt-3 font-display text-4xl font-bold">{formatPrice(earned)}</p>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gold-100" role="img" aria-label={`${paidShare}% paid out`}>
        <div className="h-full rounded-full bg-leaf-700" style={{ width: `${paidShare}%` }} />
      </div>
      <div className="mt-2 flex justify-between gap-2 text-sm">
        <span><span className="font-semibold text-leaf-700">{formatPrice(paid)}</span> paid</span>
        <span><span className={`font-semibold ${due > 0 ? 'text-clay-600' : ''}`}>{formatPrice(due)}</span> still to pay</span>
      </div>
    </section>
  );
}

const TH = 'px-3 py-2.5 text-left text-sm font-semibold text-muted first:pl-5 last:pr-5';
const TD = 'px-3 py-3 first:pl-5 last:pr-5';
const NUMBER = 'text-right tabular-nums';

function Table({ title, note, head, empty, children, hasRows }) {
  return (
    <Card className="p-0! overflow-hidden">
      <div className="px-5 pt-5">
        <h2 className="text-xl">{title}</h2>
        <p className="text-sm text-muted">{note}</p>
      </div>
      {hasRows ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse">
            <thead className="border-y border-line bg-wood-50"><tr>{head}</tr></thead>
            <tbody className="divide-y divide-line">{children}</tbody>
          </table>
        </div>
      ) : <p className="px-5 pb-5 pt-2 text-muted">{empty}</p>}
    </Card>
  );
}

const Due = ({ paise }) => (paise > 0 ? <span className="font-semibold text-clay-600">{formatPrice(paise)}</span> : <Pill tone="done">Paid</Pill>);
const Person = ({ id, name, sub, isDeleted }) => (
  <Link to={`/admin/users/${id}`} className="block leading-tight hover:underline">
    <span className="font-semibold">{name}</span> {isDeleted && <Pill tone="closed">Deleted</Pill>}
    {sub && <span className="block text-sm text-muted">{sub}</span>}
  </Link>
);

function SellersTable({ sellers }) {
  return (
    <Table title="Kitchens" note="Food sales, the platform's commission, and what each kitchen earned." hasRows={sellers.length > 0}
      empty="No completed orders in this time."
      head={<><th className={TH}>Kitchen</th><th className={`${TH} ${NUMBER}`}>Orders</th><th className={`${TH} ${NUMBER}`}>Food sales</th><th className={`${TH} ${NUMBER}`}>Commission</th><th className={`${TH} ${NUMBER}`}>Earned</th><th className={`${TH} ${NUMBER}`}>Paid</th><th className={`${TH} ${NUMBER}`}>Still to pay</th></>}>
      {sellers.map((row) => (
        <tr key={row.id}>
          <td className={TD}><Person id={row.id} name={row.kitchenName ?? row.fullName} sub={row.kitchenName && row.fullName} isDeleted={row.isDeleted} /></td>
          <td className={`${TD} ${NUMBER}`}>{row.orders}</td>
          <td className={`${TD} ${NUMBER}`}>{formatPrice(row.foodSalesPaise)}</td>
          <td className={`${TD} ${NUMBER}`}>{formatPrice(row.commissionPaise)}</td>
          <td className={`${TD} ${NUMBER} font-semibold`}>
            {formatPrice(row.earnedPaise)}
            {row.deductionsPaise > 0 && <span className="block text-xs font-normal text-muted">after {formatPrice(row.deductionsPaise)} held back</span>}
          </td>
          <td className={`${TD} ${NUMBER}`}>{formatPrice(row.paidPaise)}</td>
          <td className={`${TD} ${NUMBER}`}><Due paise={row.duePaise} /></td>
        </tr>
      ))}
    </Table>
  );
}

function PartnersTable({ partners }) {
  return (
    <Table title="Delivery partners" note="Each partner earns the full delivery charge of every order they deliver." hasRows={partners.length > 0}
      empty="No deliveries completed in this time."
      head={<><th className={TH}>Partner</th><th className={`${TH} ${NUMBER}`}>Deliveries</th><th className={`${TH} ${NUMBER}`}>Earned</th><th className={`${TH} ${NUMBER}`}>Paid</th><th className={`${TH} ${NUMBER}`}>Still to pay</th></>}>
      {partners.map((row) => (
        <tr key={row.id}>
          <td className={TD}><Person id={row.id} name={row.fullName} sub={row.isDeleted ? null : row.phone} isDeleted={row.isDeleted} /></td>
          <td className={`${TD} ${NUMBER}`}>{row.deliveries}</td>
          <td className={`${TD} ${NUMBER} font-semibold`}>{formatPrice(row.earnedPaise)}</td>
          <td className={`${TD} ${NUMBER}`}>{formatPrice(row.paidPaise)}</td>
          <td className={`${TD} ${NUMBER}`}><Due paise={row.duePaise} /></td>
        </tr>
      ))}
    </Table>
  );
}
