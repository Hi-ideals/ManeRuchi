import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Live } from './components/Live.jsx';
import { Toaster } from './components/toast.jsx';
import { Button, Notice } from './components/ui.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { AppLayout } from './layouts/AppLayout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { homeFor } from './utils/areas.js';

// A page that was opened directly always has the key 'default', so its path is used instead.
const scrollKey = ({ key, pathname }) => (key === 'default' ? pathname : key);

function Root() {
  return (
    <>
      <Outlet />
      <Live />
      <Toaster />
      <ScrollRestoration getKey={scrollKey} />
    </>
  );
}

/** Sends an old address to the page that replaced it, keeping its `?next=` and the like. */
function MovedTo({ path, add = {} }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(add)) params.set(key, value);
  return <Navigate to={`${path}${params.size ? `?${params}` : ''}`} replace />;
}

/** Hides pages the user cannot use. The backend checks every request itself. */
function RequireRole({ role }) {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  return user.role === role ? <Outlet /> : <Navigate to={homeFor(user.role)} replace />;
}

/** The shop is for customers. Delivery partners and admins go to their own area. */
function ShopOnly() {
  const { user } = useAuth();
  return user && user.role !== 'USER' ? <Navigate to={homeFor(user.role)} replace /> : <Outlet />;
}

const NotFound = () => (
  <Notice emoji="🧭" title="Page not found" action={<Button to="/" variant="dark">Go home</Button>}>
    This link does not lead anywhere.
  </Notice>
);

const Crash = () => (
  <Notice emoji="🫗" title="Something spilled" action={<Button variant="dark" onClick={() => window.location.reload()}>Reload</Button>}>
    The page could not be shown. Reloading usually helps.
  </Notice>
);

/** Loads a page's code only when it is first opened. */
const page = (load, name, props) => async () => {
  const Page = (await load())[name];
  return { Component: () => <Page {...props} /> };
};
const login = () => import('./pages/LoginPage.jsx');
const resetPages = () => import('./pages/ResetPasswordPages.jsx');
const register = () => import('./pages/RegisterPage.jsx');

const help = () => import('./pages/customer/HelpPages.jsx');
const earnings = () => import('./pages/seller/EarningsPages.jsx');
const kitchen = () => import('./pages/seller/KitchenPages.jsx');
const foodForm = () => import('./pages/seller/FoodFormPage.jsx');
const sellerOrders = () => import('./pages/seller/SellerOrderPages.jsx');
const partner = () => import('./pages/delivery/PartnerPages.jsx');
const password = () => import('./pages/PasswordPage.jsx');
const notifications = () => import('./pages/customer/NotificationsPage.jsx');
const adminOrders = () => import('./pages/admin/OrderPages.jsx');
const adminPeople = () => import('./pages/admin/PeoplePages.jsx');
const adminMoney = () => import('./pages/admin/MoneyPages.jsx');
const adminHelp = () => import('./pages/admin/ComplaintPages.jsx');
/** Pages with their own Back bar or action bar hide the tabs on phones. */
const full = { fullScreen: true };

const router = createBrowserRouter([
  {
    Component: Root,
    ErrorBoundary: Crash,
    HydrateFallback: () => null,
    children: [
      // A tapped phone alert, for any kind of account.
      { path: 'notification/:id', lazy: page(() => import('./pages/OpenNotificationPage.jsx'), 'OpenNotificationPage') },
      {
        Component: ShopOnly,
        children: [
          {
            Component: AppLayout,
            children: [
              { index: true, Component: HomePage },
              { path: 'browse', lazy: page(() => import('./pages/BrowsePage.jsx'), 'BrowsePage') },
              { path: 'food/:id', handle: full, lazy: page(() => import('./pages/FoodPage.jsx'), 'FoodPage') },
              { path: 'kitchens', lazy: page(() => import('./pages/KitchensPage.jsx'), 'KitchensPage') },
              { path: 'kitchen/:id', lazy: page(() => import('./pages/KitchenPage.jsx'), 'KitchenPage') },
              { path: 'account', lazy: page(() => import('./pages/AccountPage.jsx'), 'AccountPage') },
              {
                element: <RequireRole role="USER" />,
                children: [
                  { path: 'account/password', handle: full, lazy: page(password, 'PasswordPage') },
                  { path: 'account/addresses', handle: full, lazy: page(() => import('./pages/customer/AddressesPage.jsx'), 'AddressesPage') },
                  { path: 'bulk', handle: full, lazy: page(() => import('./pages/customer/BulkPages.jsx'), 'MyBulkRequestsPage') },
                  { path: 'bulk/new', handle: full, lazy: page(() => import('./pages/customer/BulkPages.jsx'), 'BulkRequestPage') },
                  { path: 'checkout/:id', handle: full, lazy: page(() => import('./pages/customer/CheckoutPage.jsx'), 'CheckoutPage') },
                  { path: 'orders', lazy: page(() => import('./pages/customer/OrdersPage.jsx'), 'OrdersPage') },
                  { path: 'orders/:id', handle: full, lazy: page(() => import('./pages/customer/OrderPage.jsx'), 'OrderPage') },
                  { path: 'notifications', handle: full, lazy: page(notifications, 'NotificationsPage') },
                  { path: 'help', handle: full, lazy: page(help, 'HelpPage') },
                  { path: 'help/:id', handle: full, lazy: page(help, 'ComplaintPage') },
                  {
                    path: 'seller',
                    lazy: page(kitchen, 'KitchenGate'),
                    children: [
                      { index: true, lazy: page(() => import('./pages/seller/SellerHomePage.jsx'), 'SellerHomePage') },
                      { path: 'kitchen', handle: full, lazy: page(kitchen, 'KitchenProfilePage') },
                      { path: 'food', lazy: page(() => import('./pages/seller/SellerFoodPage.jsx'), 'SellerFoodPage') },
                      { path: 'food/new', handle: full, lazy: page(foodForm, 'NewFoodPage') },
                      { path: 'food/:id', handle: full, lazy: page(foodForm, 'EditFoodPage') },
                      { path: 'bulk', handle: full, lazy: page(() => import('./pages/seller/SellerBulkPage.jsx'), 'SellerBulkPage') },
                      { path: 'orders', lazy: page(sellerOrders, 'SellerOrdersPage') },
                      { path: 'orders/:id', handle: full, lazy: page(sellerOrders, 'SellerOrderPage') },
                      { path: 'earnings', lazy: page(earnings, 'EarningsPage') },
                      { path: 'account', handle: full, lazy: page(earnings, 'AccountDetailsPage') },
                    ],
                  },
                ],
              },
              { path: '*', Component: NotFound },
            ],
          },
        ],
      },
      { path: 'login', lazy: page(login, 'LoginPage') },
      { path: 'register', lazy: page(register, 'RegisterPage') },
      { path: 'forgot-password', lazy: page(resetPages, 'ForgotPasswordPage') },
      { path: 'reset-password', lazy: page(resetPages, 'ResetPasswordPage') },
      // Old addresses of the separate logins, kept so saved links still work.
      { path: 'delivery/login', element: <MovedTo path="/login" /> },
      { path: 'admin/login', element: <MovedTo path="/login" /> },
      { path: 'delivery/register', element: <MovedTo path="/register" add={{ as: 'delivery' }} /> },
      {
        element: <RequireRole role="DELIVERY" />,
        children: [
          {
            path: 'delivery',
            Component: AppLayout,
            children: [
              {
                lazy: page(partner, 'PartnerGate'),
                children: [
                  { index: true, lazy: page(() => import('./pages/delivery/RequestsPage.jsx'), 'RequestsPage') },
                  { path: 'mine', lazy: page(() => import('./pages/delivery/DeliveriesPage.jsx'), 'DeliveriesPage') },
                  { path: 'orders/:id', handle: full, lazy: page(() => import('./pages/delivery/DeliveryPage.jsx'), 'DeliveryPage') },
                ],
              },
              { path: 'earnings', lazy: page(earnings, 'EarningsPage') },
              { path: 'payout-account', handle: full, lazy: page(earnings, 'AccountDetailsPage') },
              { path: 'account', lazy: page(partner, 'PartnerAccountPage') },
              { path: 'password', handle: full, lazy: page(password, 'PasswordPage') },
              { path: 'notifications', handle: full, lazy: page(notifications, 'NotificationsPage') },
              { path: 'help', handle: full, lazy: page(help, 'HelpPage') },
              { path: 'help/:id', handle: full, lazy: page(help, 'ComplaintPage') },
              { path: '*', Component: NotFound },
            ],
          },
        ],
      },
      {
        element: <RequireRole role="ADMIN" />,
        children: [
          {
            path: 'admin',
            lazy: page(() => import('./layouts/AdminLayout.jsx'), 'AdminLayout'),
            children: [
              { index: true, lazy: page(() => import('./pages/admin/DashboardPage.jsx'), 'DashboardPage') },
              { path: 'orders', lazy: page(adminOrders, 'AdminOrdersPage') },
              { path: 'orders/:id', handle: full, lazy: page(adminOrders, 'AdminOrderPage') },
              { path: 'partners', lazy: page(adminPeople, 'PartnersPage') },
              { path: 'users', lazy: page(adminPeople, 'UsersPage') },
              { path: 'users/:id', handle: full, lazy: page(adminPeople, 'UserPage') },
              { path: 'food', lazy: page(() => import('./pages/admin/FoodPage.jsx'), 'AdminFoodPage') },
              { path: 'payouts', lazy: page(adminMoney, 'PayoutsPage') },
              { path: 'payments', lazy: page(adminMoney, 'PaymentsPage') },
              { path: 'refunds', lazy: page(adminMoney, 'RefundsPage') },
              { path: 'complaints', lazy: page(adminHelp, 'ComplaintsPage') },
              { path: 'complaints/:id', handle: full, lazy: page(adminHelp, 'AdminComplaintPage') },
              { path: 'earnings', lazy: page(() => import('./pages/admin/EarningsPage.jsx'), 'EarningsPage') },
              { path: 'reviews', lazy: page(() => import('./pages/admin/ReviewsPage.jsx'), 'ReviewsPage') },
              { path: 'reports', lazy: page(() => import('./pages/admin/ReportsPage.jsx'), 'ReportsPage') },
              { path: 'settings', lazy: page(() => import('./pages/admin/SettingsPage.jsx'), 'SettingsPage') },
              { path: 'notifications', handle: full, lazy: page(notifications, 'NotificationsPage') },
              { path: 'password', handle: full, lazy: page(password, 'PasswordPage') },
              { path: 'account', lazy: page(() => import('./pages/admin/MenuPage.jsx'), 'MenuPage') },
              { path: '*', Component: NotFound },
              { path: 'home-page', lazy: page(() => import('./pages/admin/HomeEditorPage.jsx'), 'HomeEditorPage') },
            ],
          },
        ],
      },
    ],
  },
]);

export const App = () => <RouterProvider router={router} />;
