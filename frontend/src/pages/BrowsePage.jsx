import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { withQuery } from '../api/client.js';
import { browseQuery, homeQuery } from '../api/queries.js';
import { DayStrip } from '../components/DayStrip.jsx';
import { useDeliveryPin } from '../components/DeliverTo.jsx';
import { FoodGrid, FoodGridSkeleton } from '../components/FoodCard.jsx';
import { LoadMore } from '../components/LoadMore.jsx';
import { SearchField } from '../components/SearchField.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { Button, Chip, LoadError, Notice } from '../components/ui.jsx';
import { useSheet } from '../hooks/useSheet.js';
import { useTitle } from '../hooks/useTitle.js';
import { PRICES, SORTS } from '../utils/food.js';

const KEYS = ['q', 'category', 'day', 'max', 'sort'];

export function BrowsePage() {
  useTitle('Explore food');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const sheet = useSheet('filters');
  const deliverTo = useDeliveryPin();
  const filters = Object.fromEntries(KEYS.map((key) => [key, params.get(key) ?? '']));
  // Replacing keeps one Back press away from the previous screen, however many filters were tried.
  const apply = (changes) =>
    navigate(withQuery('/browse', { ...filters, ...changes }), { replace: true, preventScrollReset: true });

  const food = useInfiniteQuery(browseQuery({
    q: filters.q, categoryId: filters.category, deliveryFrom: filters.day, deliveryTo: filters.day,
    maxPricePaise: filters.max, sort: filters.sort, deliverTo,
  }));
  const home = useQuery({ ...homeQuery(), enabled: Boolean(filters.category) });
  const category = home.data?.categories.find(({ id }) => id === filters.category);
  const listings = food.data?.pages.flatMap((page) => page.listings) ?? [];
  const total = food.data?.pages[0].total;
  const extraFilters = [filters.max, filters.sort].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-7xl md:px-6 md:pt-10">
      <div className="safe-top sticky top-0 z-30 bg-wood-800 md:static md:bg-transparent">
        <h1 className="sr-only md:not-sr-only md:text-4xl">Explore food</h1>
        <div className="flex gap-2 px-4 py-3 md:p-0 md:pt-4">
          <SearchField live value={filters.q} onSearch={(q) => apply({ q })} autoFocus={params.has('focus')}
            className="flex-1 md:max-w-xl md:[&_input]:border-line" />
          <button type="button" onClick={sheet.open}
            aria-label={extraFilters ? `Filters, ${extraFilters} in use` : 'Filters'}
            className="tap relative grid size-13 shrink-0 place-items-center rounded-2xl bg-white/15 text-white md:hidden">
            <SlidersHorizontal aria-hidden="true" />
            {extraFilters > 0 && <span className="absolute right-1.5 top-1.5 size-3 rounded-full bg-gold-400" />}
          </button>
        </div>
      </div>

      <DayStrip value={filters.day} onChange={(day) => apply({ day })} className="scroll-px-4 px-4 pt-4 md:px-0 md:pt-6" />

      <div className="gap-10 px-4 pt-4 md:grid md:grid-cols-[220px_1fr] md:px-0 md:pt-8">
        <aside className="hidden md:block">
          <div className="sticky top-24 flex flex-col gap-7">
            <FilterFields values={filters} onChange={apply} />
          </div>
        </aside>

        <section aria-label="Results">
          {filters.category && (
            <Chip selected className="mb-4" onClick={() => apply({ category: '' })}
              aria-label={`Stop showing only ${category?.name ?? 'this category'}`}>
              {category ? `${category.emoji} ${category.name}` : 'One category'} <X className="size-4" aria-hidden="true" />
            </Chip>
          )}
          {total > 0 && <p className="mb-3 text-muted" role="status">{total} {total === 1 ? 'dish' : 'dishes'} you can order</p>}
          {food.isPending && <FoodGridSkeleton count={6} />}
          {food.isError && !listings.length && <LoadError error={food.error} retry={food.refetch} />}
          {total === 0 && (
            <Notice emoji="🥄" title="Nothing matches"
              action={<Button variant="dark" onClick={() => navigate('/browse', { replace: true })}>Clear all filters</Button>}>
              {filters.day ? 'Try another day, or choose “Any day”.' : 'Try another word or fewer filters.'}
            </Notice>
          )}
          <FoodGrid listings={listings} />
          <LoadMore query={food}><FoodGridSkeleton count={2} /></LoadMore>
        </section>
      </div>

      <Sheet isOpen={sheet.isOpen} onClose={sheet.close} title="Filters">
        <FilterSheet key={String(sheet.isOpen)} filters={filters} onApply={(draft) => sheet.closeThen(() => apply(draft))} />
      </Sheet>
    </div>
  );
}

function Choices({ title, options, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 font-display text-lg font-bold">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip key={option.label} selected={value === option.value} onClick={() => onChange(option.value)}>{option.label}</Chip>
        ))}
      </div>
    </fieldset>
  );
}

function FilterFields({ values, onChange }) {
  return (
    <>
      <Choices title="Price" options={PRICES} value={values.max} onChange={(max) => onChange({ max })} />
      <Choices title="Show first" options={SORTS} value={values.sort} onChange={(sort) => onChange({ sort })} />
    </>
  );
}

function FilterSheet({ filters, onApply }) {
  const [draft, setDraft] = useState({ max: filters.max, sort: filters.sort });
  return (
    <div className="flex flex-col gap-6">
      <FilterFields values={draft} onChange={(changes) => setDraft({ ...draft, ...changes })} />
      <Button onClick={() => onApply(draft)}>Show food</Button>
    </div>
  );
}
