import { useState } from 'react';
import { count, formatPrice } from '../utils/format.js';
import { Button, Card } from './ui.jsx';

const name = (options) => {
  const format = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
  return (day) => format.format(new Date(`${day}T00:00:00Z`));
};
const dayName = name({ day: 'numeric', month: 'short' });
const monthName = name({ month: 'short', year: 'numeric' });

/** Days stay days up to about six weeks. Longer times become weeks, then months, so bars stay readable. */
function group(daily) {
  const unit = daily.length <= 45 ? 'day' : daily.length <= 182 ? 'week' : 'month';
  const groups = new Map();
  daily.forEach((day, index) => {
    const key = { day: day.date, week: Math.floor(index / 7), month: day.date.slice(0, 7) }[unit];
    const sum = groups.get(key) ?? { from: day.date, orders: 0, salesPaise: 0, commissionPaise: 0 };
    sum.to = day.date;
    for (const field of ['orders', 'salesPaise', 'commissionPaise']) sum[field] += day[field];
    groups.set(key, sum);
  });
  const label = { day: ({ from }) => dayName(from), week: ({ from, to }) => `${dayName(from)} to ${dayName(to)}`, month: ({ from }) => monthName(from) }[unit];
  const short = unit === 'month' ? label : ({ from }) => dayName(from);
  return { unit, bars: [...groups.values()].map((bar) => ({ ...bar, label: label(bar), short: short(bar) })) };
}

/** A round number just above the highest bar, in rupees, that divides well by four. */
function niceTop(paise) {
  const rupees = Math.max(paise / 100, 4);
  const size = 10 ** Math.floor(Math.log10(rupees));
  return [1, 2, 4, 6, 8, 10].map((step) => step * size).find((top) => top >= rupees) * 100;
}
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

/** Sales over time, one bar for each day, week or month. */
export function SalesChart({ daily }) {
  const [active, setActive] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const { unit, bars } = group(daily);
  const top = niceTop(Math.max(...bars.map((bar) => bar.salesPaise)));
  const every = Math.ceil(bars.length / 4);
  const shown = bars[active];
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-xl">Sales per {unit}</h2>
        <Button variant="quiet" className="min-h-11! px-3! text-base!" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</Button>
      </div>
      {asTable ? <Table bars={bars} unit={unit} /> : (
        <>
          <p className="mb-3 min-h-12 leading-tight" aria-live="polite">
            {shown
              ? <><strong className="font-display text-xl">{formatPrice(shown.salesPaise)}</strong> <span className="text-muted">on {shown.label}<br />{count(shown.orders, 'order')}, {formatPrice(shown.commissionPaise)} commission</span></>
              : <span className="text-muted">Point at or tap a bar for its numbers.</span>}
          </p>
          <div className="flex gap-2">
            <div className="flex h-56 flex-col-reverse justify-between text-right text-xs text-muted" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((step) => <span key={step} className="-my-2 leading-4">₹{compact.format((top / 100) * (step / 4))}</span>)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative flex h-56 items-end border-b border-wood-300" onPointerLeave={() => setActive(null)}>
                {[1, 2, 3, 4].map((step) => <span key={step} className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${step * 25}%` }} aria-hidden="true" />)}
                {bars.map((bar, index) => (
                  <button key={bar.from} type="button" aria-label={`${bar.label}: ${formatPrice(bar.salesPaise)}, ${count(bar.orders, 'order')}`}
                    onPointerEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)}
                    className="relative flex h-full min-w-0 flex-1 items-end justify-center px-px outline-offset-0">
                    <span className={`w-full max-w-6 rounded-t-sm transition-colors ${active === null || active === index ? 'bg-wood-600' : 'bg-wood-300'}`}
                      style={{ height: `${(bar.salesPaise / top) * 100}%`, minHeight: bar.salesPaise ? 2 : 0 }} />
                  </button>
                ))}
              </div>
              <div className="flex text-xs text-muted" aria-hidden="true">
                {bars.map((bar, index) => (
                  <span key={bar.from} className="relative h-5 min-w-0 flex-1">
                    {index % every === 0 && <span className={`absolute top-1 whitespace-nowrap ${bars.length > 1 && index === 0 ? 'left-0' : 'left-1/2 -translate-x-1/2'}`}>{bar.short}</span>}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

const Table = ({ bars, unit }) => (
  <div className="max-h-96 overflow-auto">
    <table className="w-full text-right tabular-nums">
      <thead className="sticky top-0 bg-white text-sm text-muted">
        <tr><th className="py-2 text-left font-semibold capitalize">{unit}</th><th className="font-semibold">Orders</th><th className="font-semibold">Sales</th><th className="font-semibold">Commission</th></tr>
      </thead>
      <tbody className="divide-y divide-line">
        {bars.map((bar) => (
          <tr key={bar.from}><td className="py-2 text-left">{bar.label}</td><td>{bar.orders}</td><td>{formatPrice(bar.salesPaise)}</td><td>{formatPrice(bar.commissionPaise)}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
);
