import { timeLeft } from '../utils/format.js';
import { Pill } from './ui.jsx';

/** What a seller needs to know about their food at a glance. */
export function ListingPill({ listing }) {
  const { status, isOrderable, orderDeadline } = listing;
  if (status === 'DRAFT') return <Pill tone="closed">📝 Draft</Pill>;
  if (status === 'REMOVED') return <Pill tone="urgent">⚠️ Removed</Pill>;
  if (status === 'CLOSED') return <Pill tone="closed">Stopped</Pill>;
  if (isOrderable) return <Pill tone="done">🟢 On sale</Pill>;
  return timeLeft(orderDeadline).closed ? <Pill tone="closed">⏰ Orders closed</Pill> : <Pill>🎉 Sold out</Pill>;
}
