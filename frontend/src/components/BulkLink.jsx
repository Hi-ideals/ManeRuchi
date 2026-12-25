import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { withQuery } from '../api/client.js';

const bulkPath = (sellerId, kitchenName, listing) =>
  withQuery('/bulk/new', { seller: sellerId, kitchen: kitchenName, listing: listing?.id, title: listing?.title });

/** Anyone signed out (they log in first) or a customer can ask, but never the cook themself. */
const canAsk = (user, sellerId) => !user || (user.role === 'USER' && user.id !== sellerId);

/** Small "Bulk order" button for food cards, such as sold-out food. */
export function BulkButton({ listing, className = '' }) {
  const { user } = useAuth();
  if (!canAsk(user, listing.seller.id)) return null;
  return (
    <Link
      to={bulkPath(listing.seller.id, listing.seller.kitchenName, listing)}
      viewTransition
      className={`tap flex min-h-11 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold-400 bg-gold-100/60 px-3 font-bold text-wood-900 hover:bg-gold-100 ${className}`}
    >
      <span aria-hidden="true">🍱</span> Bulk order (5+ plates)
    </Link>
  );
}

/**
 * "Need many plates?": opens a bulk order request to this kitchen, for this food if there is one.
 * Hidden on the cook's own kitchen, and for delivery partners and admins.
 */
export function BulkLink({ sellerId, kitchenName, listing, className = '', tone = 'light' }) {
  const { user } = useAuth();
  if (!canAsk(user, sellerId)) return null;
  const to = bulkPath(sellerId, kitchenName, listing);
  const look = tone === 'dark'
    ? 'bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/15'
    : 'border-2 border-dashed border-gold-400 bg-gold-100/60 text-wood-900 hover:bg-gold-100';
  return (
    <Link to={to} viewTransition className={`tap flex items-center gap-3 rounded-3xl p-4 ${look} ${className}`}>
      <span className="text-3xl" aria-hidden="true">🍱</span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block font-display text-lg font-bold">Need 5 or more plates?</span>
        <span className="text-sm opacity-80">Ask {kitchenName} for a bulk order, for a party or the office</span>
      </span>
      <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}
