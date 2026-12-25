import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { RatingBadge } from '../components/Stars.jsx';
import { Link } from 'react-router';
import { allOf } from '../api/paged.js';
import { kitchensQuery } from '../api/queries.js';
import { useDeliveryPin } from '../components/DeliverTo.jsx';
import { LoadMore } from '../components/LoadMore.jsx';
import { SearchField } from '../components/SearchField.jsx';
import { Button, LoadError, Notice, Pill, Skeleton } from '../components/ui.jsx';
import { useFilters } from '../hooks/useFilters.js';
import { useTitle } from '../hooks/useTitle.js';
import { TabPage } from '../layouts/Page.jsx';

export function KitchensPage() {
  useTitle('Kitchens');
  const [{ q }, change] = useFilters('q');
  const deliverTo = useDeliveryPin();
  const query = useInfiniteQuery(kitchensQuery({ q, deliverTo }));
  const kitchens = allOf(query, 'kitchens');
  return (
    <TabPage title="Kitchens" width="max-w-6xl">
      <p className="mb-3 text-lg leading-snug text-muted">Home cooks near you. Open a kitchen to see what it cooks, and ask for sold-out food again.</p>
      <SearchField live value={q} onSearch={(next) => change({ q: next })} placeholder="Kitchen name or city"
        aria-label="Search kitchens" className="mb-5 md:max-w-xl [&_input]:border-line" />
      {query.isPending && <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3"><Skeleton className="h-28 rounded-3xl" /><Skeleton className="h-28 rounded-3xl" /></div>}
      {query.isError && !kitchens.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !kitchens.length && (
        <Notice emoji="🏠" title={q ? 'No kitchen found' : 'No kitchens here yet'}
          action={q && <Button variant="dark" onClick={() => change({ q: '' })}>Show all kitchens</Button>}>
          {q ? 'Try another name or city.' : 'Kitchens appear here once they put food on sale.'}
        </Notice>
      )}
      <div className="grid gap-3 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
        {kitchens.map((kitchen) => <KitchenCard key={kitchen.id} kitchen={kitchen} />)}
      </div>
      <LoadMore query={query}><Skeleton className="h-28 rounded-3xl" /></LoadMore>
    </TabPage>
  );
}

function KitchenCard({ kitchen }) {
  const onSale = kitchen.dishesOnSale;
  return (
    <Link to={`/kitchen/${kitchen.id}`} viewTransition className="tap flex items-center gap-4 rounded-3xl bg-white p-3 shadow-card md:p-4">
      {kitchen.coverUrl
        ? <img src={kitchen.coverUrl} alt="" loading="lazy" className="size-22 shrink-0 rounded-2xl bg-wood-100 object-cover" />
        : <span className="grid size-22 shrink-0 place-items-center rounded-2xl bg-gold-100 text-4xl" aria-hidden="true">🧑‍🍳</span>}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl leading-tight">{kitchen.kitchenName}</h2>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">{kitchen.city}<RatingBadge rating={kitchen.rating} /></p>
        {kitchen.description && <p className="mt-0.5 line-clamp-1 text-sm">{kitchen.description}</p>}
        <div className="mt-1.5">
          {onSale > 0
            ? <Pill tone="done">🟢 {onSale === 1 ? '1 dish' : `${onSale} dishes`} on sale</Pill>
            : <Pill tone="closed">All sold out · ask again</Pill>}
        </div>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
    </Link>
  );
}
