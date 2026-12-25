import {
  Bike, ChartColumn, CookingPot, CreditCard, Gauge, HandCoins, ImageUp, IndianRupee, MessageCircleQuestion, ReceiptText, RotateCcw, Settings, Star, Users,
} from 'lucide-react';

export const ADMIN_SECTIONS = [
  { to: '/admin', label: 'Dashboard', Icon: Gauge, end: true },
  { to: '/admin/orders', label: 'Orders', Icon: ReceiptText },
  { to: '/admin/partners', label: 'Delivery partners', Icon: Bike },
  { to: '/admin/users', label: 'People', Icon: Users },
  { to: '/admin/food', label: 'Food', Icon: CookingPot },
  { to: '/admin/earnings', label: 'Earnings', Icon: IndianRupee },
  { to: '/admin/payouts', label: 'Payouts', Icon: HandCoins },
  { to: '/admin/payments', label: 'Payments', Icon: CreditCard },
  { to: '/admin/refunds', label: 'Refunds', Icon: RotateCcw },
  { to: '/admin/complaints', label: 'Complaints', Icon: MessageCircleQuestion },
  { to: '/admin/reviews', label: 'Reviews', Icon: Star },
  { to: '/admin/reports', label: 'Reports', Icon: ChartColumn },
  { to: '/admin/home-page', label: 'Home page photos', Icon: ImageUp },
  { to: '/admin/settings', label: 'Settings', Icon: Settings },
];
