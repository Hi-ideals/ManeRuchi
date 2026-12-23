import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { homeQuery } from '../api/queries.js';
import { Skeleton } from './ui.jsx';

/** The admin's photo of this food, or its emoji when there is none. `className` sets the size. */
export function CategoryPicture({ category, className = '' }) {
  const [broken, setBroken] = useState(null);
  const src = category.image?.thumbUrl;
  if (src && broken !== src) {
    return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(src)}
      className={`aspect-square rounded-full bg-wood-100 object-cover shadow-card ${className}`} />;
  }
  return (
    <span className={`@container grid aspect-square place-items-center rounded-full bg-white shadow-card ${className}`} aria-hidden="true">
      <span className="text-[52cqw] leading-none">{category.emoji}</span>
    </span>
  );
}

// Phones show two rows after this many, desktops from this many, so neither looks half empty.
const PHONE_ONE_ROW = 6;
const DESKTOP_TWO_ROWS = 12;

/**
 * The home page's foods to pick from. Only those with a photo are shown: emoji look out of
 * place beside photos. Many of them make two rows that scroll sideways, with arrows on desktop.
 */
export function Categories() {
  const { data, isPending } = useQuery(homeQuery());
  const withPhotos = data?.categories.filter((category) => category.image) ?? [];
  const strip = useRef(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const element = strip.current;
    if (!element) return;
    setEnds({
      start: element.scrollLeft <= 4,
      end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 4,
    });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, withPhotos.length]);

  if (!isPending && !withPhotos.length) return null;
  const scroll = (direction) =>
    strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.8, behavior: 'smooth' });
  const twoRows = withPhotos.length > PHONE_ONE_ROW;
  const desktopOneRow = withPhotos.length < DESKTOP_TWO_ROWS;

  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl md:text-3xl">Order our best food options</h2>
        {!(ends.start && ends.end) && (
          <div className="hidden gap-2 md:flex">
            <ArrowButton label="Earlier foods" disabled={ends.start} onClick={() => scroll(-1)}><ArrowLeft className="size-5" /></ArrowButton>
            <ArrowButton label="More foods" disabled={ends.end} onClick={() => scroll(1)}><ArrowRight className="size-5" /></ArrowButton>
          </div>
        )}
      </div>
      {/* In two rows the order still reads along each row, as the admin arranged it. */}
      <div ref={strip} onScroll={measure}
        style={twoRows ? { gridTemplateColumns: `repeat(${Math.ceil(withPhotos.length / 2)}, max-content)` } : undefined}
        className={`scroll-row -mx-4 mt-4 scroll-px-4 gap-x-5 gap-y-5 px-4 pb-2 pt-1 md:mx-0 md:mt-6 md:gap-x-10 md:gap-y-8 md:px-0
          ${twoRows ? 'grid!' : ''} ${desktopOneRow ? 'md:flex!' : ''}`}>
        {isPending
          ? [1, 2, 3, 4, 5, 6].map((key) => <Skeleton key={key} className="size-24 rounded-full md:size-36" />)
          : withPhotos.map((category) => (
            <Link key={category.id} to={`/browse?category=${category.id}`} viewTransition
              className="group w-24 text-center md:w-36">
              <CategoryPicture category={category}
                className="tap w-full ring-4 ring-white transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:shadow-lg" />
              <span className="mt-2.5 block text-base font-medium leading-tight text-ink/85 md:text-xl">{category.name}</span>
            </Link>
          ))}
      </div>
    </section>
  );
}

const ArrowButton = ({ label, disabled, onClick, children }) => (
  <button type="button" aria-label={label} disabled={disabled} onClick={onClick}
    className="grid size-10 place-items-center rounded-full bg-wood-100 text-wood-800 transition-colors hover:bg-wood-200 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-wood-100">
    {children}
  </button>
);
