import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { reportQuery } from '../../api/admin.js';
import { StatTile } from '../../components/admin.jsx';
import { SalesChart } from '../../components/SalesChart.jsx';
import { Card, Chip, Field, LoadError, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { count, dayFromNow, formatPrice } from '../../utils/format.js';

const today = () => dayFromNow(0);
const RANGES = [
  ['Today', () => ({ from: today(), to: today() })],
  ['7 days', () => ({ from: dayFromNow(-6), to: today() })],
  ['30 days', () => ({ from: dayFromNow(-29), to: today() })],
  ['This month', () => ({ from: `${today().slice(0, 7)}-01`, to: today() })],
  ['This year', () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() })],
];

export function ReportsPage() {
  useTitle('Reports');
  const [filters, change] = useFilters('from', 'to');
  const range = { from: filters.from || dayFromNow(-29), to: filters.to || today() };
  const { data: report, error, isPending, isFetching, refetch } = useQuery({
    ...reportQuery(range),
    placeholderData: (previous) => previous,
  });
  const problem = error && Object.values(error.fields ?? {})[0];
  return (
    <TabPage title="Reports" width="max-w-6xl">
      <div className="mb-6 flex flex-col gap-3">
        <div className="scroll-row -mx-4 scroll-px-4 gap-2 px-4 md:mx-0 md:flex-wrap md:px-0">
          {RANGES.map(([label, get]) => {
            const { from, to } = get();
            return <Chip key={label} selected={from === range.from && to === range.to} onClick={() => change({ from, to })}>{label}</Chip>;
          })}
        </div>
        <div className="grid max-w-md grid-cols-2 gap-3">
          <Field label="From" type="date" value={range.from} max={today()} onChange={(event) => change({ from: event.target.value })} />
          <Field label="To" type="date" value={range.to} max={today()} onChange={(event) => change({ to: event.target.value })} />
        </div>
        {problem && <p role="alert" className="font-medium text-clay-600">{problem}</p>}
      </div>
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !problem && !report && <LoadError error={error} retry={refetch} />}
      {report && !problem && (
        <div className={`flex flex-col gap-6 transition-opacity ${isFetching ? 'opacity-60' : ''}`}><Report report={report} /></div>
      )}
    </TabPage>
  );
}

function Report({ report }) {
  const { summary } = report;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Sales" value={formatPrice(summary.salesPaise)} note={count(summary.orders, 'order')} />
        <StatTile label="Your commission" value={formatPrice(summary.commissionPaise)} />
        <StatTile label="Delivery charges" value={formatPrice(summary.deliveryPaise)} note="go to the partners" />
        <StatTile label="Refunded" value={formatPrice(summary.refundedPaise)} note={count(summary.cancelledOrders, 'cancelled order')} />
      </dl>
      <SalesChart daily={report.daily} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Ranking title="Best kitchens" rows={report.topSellers.map((seller) => ({
          key: seller.sellerId, name: seller.kitchenName, note: count(seller.orders, 'order'), value: formatPrice(seller.foodPaise),
        }))} />
        <Ranking title="Most ordered food" rows={report.topFood.map((food) => ({
          key: food.title, name: food.title, note: formatPrice(food.foodPaise), value: count(food.portions, 'portion'),
        }))} />
      </div>
    </>
  );
}

function Ranking({ title, rows }) {
  const [showAll, setShowAll] = useState(false);
  return (
    <Card>
      <h2 className="mb-2 text-xl">{title}</h2>
      {!rows.length && <p className="text-muted">No sales in this time.</p>}
      <ol className="divide-y divide-line">
        {(showAll ? rows : rows.slice(0, 5)).map((row, index) => (
          <li key={row.key} className="flex items-center gap-3 py-2.5">
            <span className="w-6 font-display text-lg font-bold text-muted">{index + 1}</span>
            <span className="min-w-0 flex-1 leading-tight"><span className="block truncate font-semibold">{row.name}</span><span className="text-sm text-muted">{row.note}</span></span>
            <span className="font-semibold">{row.value}</span>
          </li>
        ))}
      </ol>
      {rows.length > 5 && <button type="button" className="min-h-11 font-semibold text-wood-700" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : 'Show all'}</button>}
    </Card>
  );
}
