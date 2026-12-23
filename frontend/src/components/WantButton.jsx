import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import { askAgain, takeBackAsk, useChange, wantedQuery } from '../api/mine.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from './ui.jsx';

export const askedText = (count) => (count === 1 ? '1 person asked for it' : `${count} people asked for it`);

/** "I want this again" for sold-out food. The kitchen sees how many asked, and everyone hears when it is back. */
export function WantButton({ listing, className = '' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const wanted = useQuery({ ...wantedQuery(), enabled: user?.role === 'USER' });
  const hasAsked = wanted.data?.includes(listing.id) ?? false;
  const ask = useChange(() => askAgain(listing.id), 'Done! We will tell you when it is back 🔔');
  const takeBack = useChange(() => takeBackAsk(listing.id), 'Request taken back');
  // The cook's own food: no asking, but a quick way to put it on sale again.
  if (user?.id === listing.seller.id) {
    return <Button to={`/seller/food/new?copy=${listing.id}`} className={className}>Your food · Sell it again</Button>;
  }
  if (!user) {
    return (
      <Button variant="dark" className={className} onClick={() => navigate(`/login?next=${encodeURIComponent(pathname)}`)}>
        🙋 I want this again
      </Button>
    );
  }
  return hasAsked
    ? <Button variant="outline" className={className} busy={takeBack.isPending} onClick={() => takeBack.mutate()}>✓ You asked · Undo</Button>
    : <Button variant="dark" className={className} busy={ask.isPending || wanted.isPending} onClick={() => ask.mutate()}>🙋 I want this again</Button>;
}
