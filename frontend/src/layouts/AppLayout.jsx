import { ArrowLeftRight, Bike, ChefHat, CookingPot, House, IndianRupee, Package, ReceiptText, Search, ShoppingBag, Store, UserRound } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useMatches } from 'react-router';
import { AppStatus } from '../components/AppStatus.jsx';
import { DeliverTo } from '../components/DeliverTo.jsx';
import { Button } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useIsMobile } from '../hooks/device.js';
import { firstName } from '../utils/format.js';
import { BackToTop } from '../components/BackToTop.jsx';
import { BottomTabs } from './BottomTabs.jsx';
import { Logo } from './Logo.jsx';
import { NotificationBell } from './NotificationBell.jsx';

const MODES = {
  shop: {
    tabs: [
      { to: '/', label: 'Home', Icon: House, end: true },
      { to: '/browse', label: 'Explore', Icon: Search },
      { to: '/kitchens', label: 'Kitchens', Icon: Store },
      { to: '/orders', label: 'Orders', Icon: ReceiptText },
      { to: '/account', label: 'Account', Icon: UserRound },
    ],
  },
  seller: {
    name: 'Seller Mode',
    tabs: [
      { to: '/seller', label: 'Kitchen', Icon: ChefHat, end: true },
      { to: '/seller/orders', label: 'Orders', Icon: ReceiptText },
      { to: '/seller/food', label: 'Food', Icon: CookingPot },
      { to: '/seller/earnings', label: 'Earnings', Icon: IndianRupee },
    ],
  },
  delivery: {
    name: 'Delivery partner',
    tabs: [
      { to: '/delivery', label: 'Requests', Icon: Bike, end: true },
      { to: '/delivery/mine', label: 'Deliveries', Icon: Package },
      { to: '/delivery/earnings', label: 'Earnings', Icon: IndianRupee },
      { to: '/delivery/account', label: 'Account', Icon: UserRound },
    ],
  },
};

/** The address says which part of the app is open. */
const useMode = () => useLocation().pathname.match(/^\/(seller|delivery)(?=\/|$)/)?.[1] ?? 'shop';

/** Phones get an app with bottom tabs. Larger screens get a website. */
export function AppLayout() {
  const isMobile = useIsMobile();
  // A route sets `fullScreen` when it has its own action bar, like a food page.
  const fullScreen = useMatches().some((match) => match.handle?.fullScreen);
  const hasTabs = isMobile && !fullScreen;
  const { user } = useAuth();
  const mode = useMode();
  const hasModeButton = hasTabs && user?.role === 'USER' && mode !== 'delivery';
  // The page keeps its place in this tree, so turning a phone sideways does not clear a form.
  return (
    <div className={`flex min-h-dvh flex-col ${hasTabs ? (hasModeButton ? 'pb-40' : 'pb-24') : ''}`}>
      <AppStatus />
      {!isMobile && <SiteHeader />}
      <main className="min-w-0 flex-1"><Outlet /></main>
      <BackToTop />
      {!isMobile && mode !== 'delivery' && <SiteFooter />}
      {hasModeButton && <ModeButton />}
      {hasTabs && <BottomTabs tabs={MODES[mode].tabs} />}
    </div>
  );
}

/**
 * A menu link: an icon and its name in a pill. The open page is gold. On narrower screens
 * only the open page keeps its name, so the header never runs out of room.
 */
function MenuLink({ to, end, Icon, children }) {
  return (
    <NavLink to={to} end={end} viewTransition title={children}
      className={({ isActive }) => `group flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-3 font-display font-semibold transition-all duration-200 ${
        isActive
          ? 'bg-gold-400 text-wood-900 shadow-md shadow-black/25'
          : 'text-wood-100 hover:bg-white/10 hover:text-white'}`}>
      {({ isActive }) => (
        <>
          <Icon className={`size-[1.15rem] shrink-0 transition-transform duration-200 ${isActive ? '' : 'group-hover:-translate-y-0.5'}`} aria-hidden="true" />
          <span className={isActive ? '' : 'max-xl:sr-only'}>{children}</span>
        </>
      )}
    </NavLink>
  );
}

/** The signed-in person: their initials in a gold circle, and their first name. */
function AccountLink({ user }) {
  const initials = user.fullName.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return (
    <NavLink to="/account" viewTransition title="Your account"
      className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 font-display font-semibold ring-1 transition-colors ${
        isActive ? 'bg-white/15 ring-gold-400' : 'ring-white/15 hover:bg-white/10'}`}>
      <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-gold-300 to-gold-500 text-sm font-bold text-wood-900" aria-hidden="true">{initials}</span>
      <span className="max-w-28 truncate">{firstName(user.fullName)}</span>
    </NavLink>
  );
}

const SHOP_LINKS = [
  { to: '/browse', label: 'Explore food', Icon: Search },
  { to: '/kitchens', label: 'Kitchens', Icon: Store },
];

function SiteHeader() {
  const { user } = useAuth();
  const mode = useMode();
  const isShop = mode === 'shop';
  const { name, tabs } = MODES[mode];
  // The mode switch already leads back to buying food.
  const links = isShop
    ? [...SHOP_LINKS, ...(user ? [{ to: '/orders', label: 'My orders', Icon: ReceiptText }] : [])]
    : tabs.filter(({ to }) => to !== '/');
  return (
    <header className="keep-header sticky top-0 z-40 bg-wood-800 text-white shadow-[0_6px_20px_-12px_rgba(0,0,0,0.6)]">
      <div className="mx-auto flex h-18 max-w-7xl items-center gap-4 px-6 lg:gap-6">
        <Logo />
        {user?.role === 'USER'
          ? <ModeSwitch />
          : !isShop && <span className="rounded-full bg-gold-400 px-3 font-display font-bold text-wood-900">{name}</span>}
        {isShop && <DeliverTo className="max-lg:hidden" />}
        <nav aria-label="Main" className="ml-auto flex items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-full bg-black/20 p-1 ring-1 ring-white/10">
            {links.map(({ to, label, end, Icon }) => <MenuLink key={to} to={to} end={end} Icon={Icon}>{label}</MenuLink>)}
          </div>
          {user && <span className="rounded-full ring-1 ring-white/15 transition-colors hover:bg-white/5"><NotificationBell /></span>}
          {user && mode !== 'delivery' && <AccountLink user={user} />}
          {!user && (
            <>
              <NavLink to="/login" viewTransition
                className="flex min-h-11 items-center rounded-full px-4 font-display font-semibold ring-1 ring-white/20 transition-colors hover:bg-white/10">
                Log in
              </NavLink>
              <Button to="/register" className="min-h-11! rounded-full! text-base! shadow-md shadow-black/25">Sign up</Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

/** One account, two modes. This shows which one is open and switches to the other. */
function ModeSwitch() {
  const mode = useMode();
  const side = (isActive) => `flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 font-display font-bold transition-colors lg:px-4 ${
    isActive ? 'bg-gold-400 text-wood-900' : 'text-wood-100 hover:bg-white/10 hover:text-white'}`;
  return (
    <nav aria-label="Mode" className="flex shrink-0 rounded-full bg-black/25 p-1 ring-1 ring-white/15">
      <NavLink to="/" viewTransition aria-current={mode === 'shop' ? 'page' : undefined} className={() => side(mode === 'shop')}>
        <ShoppingBag className="size-4" aria-hidden="true" /> Customer
      </NavLink>
      <NavLink to="/seller" viewTransition aria-current={mode === 'seller' ? 'page' : undefined} className={() => side(mode === 'seller')}>
        <ChefHat className="size-4" aria-hidden="true" /> Seller
      </NavLink>
    </nav>
  );
}

/** On phones: a round button above the tabs that switches to the other mode. */
function ModeButton() {
  const isSeller = useMode() === 'seller';
  const [to, Icon, label, name] = isSeller ? ['/', ShoppingBag, 'Buy', 'Customer'] : ['/seller', ChefHat, 'Sell', 'Seller'];
  return (
    <Link to={to} viewTransition aria-label={`Switch to ${name} mode`}
      className="tap fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 z-40 flex size-16 flex-col items-center justify-center rounded-full bg-gold-400 text-wood-900 shadow-card ring-4 ring-white">
      <span className="flex items-center"><ArrowLeftRight className="size-3.5" aria-hidden="true" /><Icon className="size-6" aria-hidden="true" /></span>
      <span className="font-display text-xs font-bold leading-none">{label}</span>
    </Link>
  );
}

function SiteFooter() {
  const { user } = useAuth();
  return (
    <footer className="mt-20 border-t-4 border-gold-400 bg-wood-900 text-wood-100">
      <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-8 px-6 py-10">
        <div className="max-w-xs text-white">
          <Logo className="h-24" />
          <p className="mt-3 text-wood-200">Home-cooked food, ordered ahead and brought to your door.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-2 font-medium">
          <Link className="py-2 hover:text-white" to="/browse">Explore food</Link>
          <Link className="py-2 hover:text-white" to="/kitchens">Kitchens</Link>
          {!user && <Link className="py-2 hover:text-white" to="/delivery/register">Deliver with us</Link>}
          {!user && <Link className="py-2 hover:text-white" to="/delivery/login">Delivery partner login</Link>}
          {!user && <Link className="py-2 hover:text-white" to="/admin/login">Admin login</Link>}
        </nav>
      </div>
    </footer>
  );
}
