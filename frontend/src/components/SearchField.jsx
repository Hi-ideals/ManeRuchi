import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Reports on Enter. With `live`, also reports after a short pause in typing. */
export function SearchField({ value, onSearch, live = false, className = '', ...props }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (!live || text.trim() === value) return undefined;
    const timer = setTimeout(() => onSearch(text.trim()), 400);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <form role="search" className={`relative ${className}`}
      onSubmit={(event) => { event.preventDefault(); onSearch(text.trim()); }}>
      <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
      <input type="text" inputMode="search" enterKeyHint="search" aria-label="Search food or kitchens"
        placeholder="Search dosa, biryani, a kitchen…" value={text} onChange={(event) => setText(event.target.value)}
        className="h-13 w-full rounded-2xl border-2 border-transparent bg-white pl-12 pr-12 text-lg text-ink outline-none placeholder:text-muted/80 focus:border-gold-400"
        {...props} />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => { setText(''); onSearch(''); }}
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted">
          <X className="size-5" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
