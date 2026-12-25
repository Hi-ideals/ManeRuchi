import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { dashboardQuery } from '../../api/admin.js';
import { StatTile } from '../../components/admin.jsx';
import { LoadError, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { NotificationBell } from '../../layouts/NotificationBell.jsx';
import { TabPage } from '../../layouts/Page.jsx';
import { formatPrice } from '../../utils/format.js';
import { PushBanner } from '../../components/PushAlerts.jsx';

const TASKS = [
  ['sellersToApprove', '👩‍🍳', 'Sellers to approve', '/admin/users?show=SELLERS_TO_APPROVE'],
  ['partnersToApprove', '🛵', 'Delivery partners to approve', '/admin/partners?status=PENDING'],
  ['ordersWithoutPartner', '📣', 'Orders without a delivery partner', '/admin/orders?show=UNASSIGNED'],
  ['overdueOrders', '⏰', 'Orders past their delivery day', '/admin/orders?show=OVERDUE'],
  ['openComplaints', '💬', 'Open complaints', '/admin/complaints'],
  ['refundsWithProblems', '↩️', 'Refunds with a problem', '/admin/refunds'],
];

export function DashboardPage() {
  useTitle('Dashboard');
  const { data, error, isPending, refetch } = useQuery(dashboardQuery());
  return (
    <TabPage title="Dashboard" width="max-w-6xl" action={<span className="md:hidden"><NotificationBell /></span>}>
      {isPending && <Skeleton className="h-96 rounded-3xl" />}
      {error && !data && <LoadError error={error} retry={refetch} />}
      {data && <Dashboard {...data} />}
    </TabPage>
  );
}

function Dashboard({ counts, allTime, today, attention }) {
  const tasks = TASKS.filter(([key]) => attention[key] > 0);
  const isQuiet = !tasks.length && !attention.payoutsDuePaise;
  const tiles = 'grid grid-cols-2 gap-3 lg:grid-cols-4';
  return (
    <div className="flex flex-col gap-8">
      <PushBanner who="admin" />
      <section>
        <h2 className="mb-3 text-2xl">Needs your attention</h2>
        {isQuiet && <p className="rounded-3xl bg-leaf-50 p-5 text-lg text-leaf-700">✅ All good. Nothing is waiting for you.</p>}
        <ul className="grid gap-3 lg:grid-cols-2">
          {tasks.map(([key, emoji, label, to]) => <Task key={key} emoji={emoji} label={label} value={attention[key]} to={to} />)}
          {attention.payoutsDuePaise > 0 && (
            <Task emoji="💰" label="To pay to sellers and partners" value={formatPrice(attention.payoutsDuePaise)} to="/admin/payouts" />
          )}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-2xl">Today</h2>
        <dl className={tiles}>
          <StatTile label="Orders" value={today.orders} />
          <StatTile label="Sales" value={formatPrice(today.salesPaise)} />
          <StatTile label="Your commission" value={formatPrice(today.commissionPaise)} />
          <StatTile label="Orders on their way" value={counts.activeOrders} note="paid, not yet delivered" />
        </dl>
      </section>
      <section>
        <h2 className="mb-3 text-2xl">So far</h2>
        <dl className={tiles}>
          <StatTile label="Orders" value={allTime.orders} />
          <StatTile label="Sales" value={formatPrice(allTime.salesPaise)} />
          <StatTile label="Your commission" value={formatPrice(allTime.commissionPaise)} />
          <StatTile label="Food on sale" value={counts.openListings} />
          <StatTile label="Customers and sellers" value={counts.users} />
          <StatTile label="Kitchens" value={counts.sellers} />
          <StatTile label="Delivery partners" value={counts.partners} note={`${counts.partnersOnline} online now`} />
        </dl>
      </section>
    </div>
  );
}

const Task = ({ emoji, label, value, to }) => (
  <li>
    <Link to={to} className="tap flex min-h-18 items-center gap-4 rounded-3xl bg-white px-5 py-3 shadow-card">
      <span className="text-3xl" aria-hidden="true">{emoji}</span>
      <span className="flex-1 text-lg leading-tight">{label}</span>
      <span className="font-display text-2xl font-bold text-clay-600">{value}</span>
      <ChevronRight className="size-5 text-muted" aria-hidden="true" />
    </Link>
  </li>
);
