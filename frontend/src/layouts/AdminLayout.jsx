import { LogOut, Menu } from 'lucide-react';
import { NavLink, Outlet, useMatches } from 'react-router';
import { AppStatus } from '../components/AppStatus.jsx';
import { useIsMobile } from '../hooks/device.js';
import { useLogout } from '../hooks/useLogout.js';
import { ADMIN_SECTIONS } from '../utils/admin-sections.js';
import { BottomTabs } from './BottomTabs.jsx';
import { Logo } from './Logo.jsx';
import { NotificationBell } from './NotificationBell.jsx';

const section = (label) => ADMIN_SECTIONS.find((item) => item.label === label);
const TABS = [
  section('Dashboard'), section('Orders'), section('Payouts'),
  { to: '/admin/account', label: 'More', Icon: Menu },
];

/** A menu at the side on desktop, and tabs on phones, where "More" lists every section. */
export function AdminLayout() {
  const isMobile = useIsMobile();
  const fullScreen = useMatches().some((match) => match.handle?.fullScreen);
  const hasTabs = isMobile && !fullScreen;
  return (
    <div className={`min-h-dvh md:flex ${hasTabs ? 'pb-24' : 'pb-10 md:pb-0'}`}>
      {!isMobile && <SideMenu />}
      <main className="min-w-0 flex-1 md:pb-10">
        <AppStatus />
        <Outlet />
      </main>
      {hasTabs && <BottomTabs tabs={TABS} />}
    </div>
  );
}

const link = ({ isActive }) =>
  `flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium transition-colors ${isActive ? 'bg-gold-400 font-bold text-wood-900' : 'hover:bg-white/10'}`;

function SideMenu() {
  const [logOut, isLeaving] = useLogout();
  return (
    <aside className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col overflow-y-auto bg-wood-800 p-4 text-white">
      <div className="mb-4 flex items-center justify-between"><Logo className="h-20" /><NotificationBell /></div>
      <nav aria-label="Admin" className="flex flex-1 flex-col gap-0.5">
        {ADMIN_SECTIONS.map(({ to, label, Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={link}><Icon className="size-5" aria-hidden="true" /> {label}</NavLink>
        ))}
      </nav>
      <button type="button" disabled={isLeaving} onClick={logOut} className="mt-4 flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium hover:bg-white/10">
        <LogOut className="size-5" aria-hidden="true" /> Log out
      </button>
    </aside>
  );
}
