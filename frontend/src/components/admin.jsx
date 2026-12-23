import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listQuery } from '../api/admin.js';
import { allOf } from '../api/paged.js';
import { useForm } from '../hooks/useForm.js';
import { LoadMore } from './LoadMore.jsx';
import { SearchField } from './SearchField.jsx';
import { Button, Chip, Field, FormError, LoadError, Notice, Skeleton } from './ui.jsx';

/** The search box and filter buttons above a list. `options` are `[value, label]`. */
export function ListTools({ search, onSearch, placeholder, options, value, onChoose, children }) {
  return (
    <div className="mb-4 flex flex-col gap-3">
      {onSearch && (
        <SearchField live value={search} onSearch={onSearch} placeholder={placeholder} aria-label={placeholder} className="[&_input]:border-line" />
      )}
      {options && (
        <div className="scroll-row -mx-4 scroll-px-4 gap-2 px-4 md:mx-0 md:flex-wrap md:px-0">
          {options.map(([option, label]) => (
            <Chip key={label} selected={value === option} onClick={() => onChoose(option)}>{label}</Chip>
          ))}
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * An admin list that loads page by page: a table on desktop, cards on phones.
 * `columns` are `{ label, width, render }`. The first one is the card's title.
 * With `to(row)` every row is a link.
 */
export function AdminList({ name, items = name, params, columns, to, empty = 'Nothing here' }) {
  const query = useInfiniteQuery(listQuery(name, params));
  const rows = allOf(query, items);
  if (query.isPending) return <Skeleton className="h-60 rounded-3xl" />;
  if (query.isError && !rows.length) return <LoadError error={query.error} retry={query.refetch} />;
  if (!rows.length) return <Notice emoji="🍃" title={empty}>Try another filter, or come back later.</Notice>;

  const grid = 'md:grid md:grid-cols-(--columns) md:items-center md:gap-4 md:px-5';
  const style = { '--columns': columns.map(({ width = 'minmax(0,1fr)' }) => width).join(' ') };
  const total = query.data.pages[0].total;
  return (
    <>
      <p className="mb-2 text-sm text-muted" role="status">{total} {total === 1 ? 'result' : 'results'}</p>
      <div className="md:overflow-hidden md:rounded-3xl md:bg-white md:shadow-card" style={style}>
        <div className={`hidden border-b border-line py-3 text-sm font-semibold text-muted ${grid}`} aria-hidden="true">
          {columns.map(({ label }) => <span key={label}>{label}</span>)}
        </div>
        <ul className="flex flex-col gap-3 md:gap-0 md:divide-y md:divide-line">
          {rows.map((row, index) => {
            const cells = columns.map((column, position) => <Cell key={column.label} {...column} row={row} isTitle={!position} />);
            const look = `flex flex-col gap-1 rounded-3xl bg-white p-4 shadow-card md:rounded-none md:py-3 md:shadow-none ${grid}`;
            return (
              <li key={row.id ?? row.userId ?? index}>
                {to
                  ? <Link to={to(row)} className={`${look} md:hover:bg-wood-50`}>{cells}</Link>
                  : <div className={look}>{cells}</div>}
              </li>
            );
          })}
        </ul>
      </div>
      <LoadMore query={query} />
    </>
  );
}

function Cell({ label, render, row, isTitle }) {
  if (isTitle) return <div className="min-w-0 text-lg font-semibold leading-tight md:text-base">{render(row)}</div>;
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 md:block">
      <span className="shrink-0 text-sm text-muted md:sr-only">{label}</span>
      <span className="min-w-0 wrap-break-word text-right md:block md:text-left">{render(row)}</span>
    </div>
  );
}

/** Two short lines in one cell. */
export const Two = ({ top, bottom }) => (
  <>{top}<span className="block text-sm font-normal text-muted">{bottom}</span></>
);

/** A text that must be given before something is done. `onSubmit(text)` may throw. */
export function ReasonForm({ label = 'Why?', hint, start = '', submitLabel, onSubmit }) {
  const form = useForm({ reason: start }, ({ reason }) => onSubmit(reason));
  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <FormError>{form.message}</FormError>
      <Field label={label} multiline maxLength={500} hint={hint} {...form.field('reason')} />
      <Button type="submit" busy={form.busy}>{submitLabel}</Button>
    </form>
  );
}

export const StatTile = ({ label, value, note }) => (
  <div className="rounded-3xl bg-white p-4 shadow-card md:p-5">
    <dt className="leading-tight text-muted">{label}</dt>
    <dd className="mt-1 font-display text-2xl font-bold leading-tight md:text-3xl">{value}</dd>
    {note && <dd className="text-sm text-muted">{note}</dd>}
  </div>
);

/** For rupee inputs, which hold text while the backend works in paise. */
export const toPaise = (rupees) => Math.round(Number(rupees) * 100);
export const onlyRupees = (text) => text.replace(/[^\d.]/g, '');
