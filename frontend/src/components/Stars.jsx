import { useInfiniteQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useId } from 'react';
import { allOf } from '../api/paged.js';
import { LoadMore } from './LoadMore.jsx';
import { Skeleton } from './ui.jsx';

export const STAR_WORDS = ['', 'Did not like it', 'Could be better', 'It was okay', 'Tasty', 'Loved it!'];

/** Five stars, filled as far as `value` goes, halves included. */
export function Stars({ value, className = 'size-4' }) {
  return (
    <span className="inline-flex shrink-0 gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = Math.max(0, Math.min(1, value - n + 1));
        return (
          <span key={n} className="relative inline-block">
            <Star className={`${className} fill-wood-100 text-wood-100`} aria-hidden="true" />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className={`${className} fill-gold-500 text-gold-500`} aria-hidden="true" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** "★ 4.5 (12)": small, for cards. Shows nothing until someone has rated. */
export function RatingBadge({ rating, className = '', dark = false }) {
  if (!rating?.count) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-bold ${dark ? 'text-white' : 'text-wood-900'} ${className}`}
      aria-label={`Rated ${rating.average} out of 5 by ${rating.count} ${rating.count === 1 ? 'person' : 'people'}`}>
      <Star className="size-4 fill-gold-500 text-gold-500" aria-hidden="true" />
      {rating.average.toFixed(1)}
      <span className={`font-medium ${dark ? 'text-wood-100' : 'text-muted'}`}>({rating.count})</span>
    </span>
  );
}

/** Big stars to tap, with a word for the choice. Works with the keyboard as a radio group. */
export function StarPicker({ value, onChange, error }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">Your stars</legend>
      <div className="flex justify-center gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="tap cursor-pointer rounded-xl p-1 has-focus-visible:ring-2 has-focus-visible:ring-wood-600">
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)}
              className="sr-only" aria-invalid={Boolean(error)} />
            <Star aria-hidden="true"
              className={`size-11 transition-colors ${n <= value ? 'fill-gold-500 text-gold-500' : 'fill-white text-wood-200'}`} />
            <span className="sr-only">{n} {n === 1 ? 'star' : 'stars'}, {STAR_WORDS[n]}</span>
          </label>
        ))}
      </div>
      <p className={`mt-1 min-h-6 text-center font-display text-lg font-bold ${error ? 'text-clay-600' : 'text-wood-800'}`}>
        {error || STAR_WORDS[value] || 'Tap the stars'}
      </p>
    </fieldset>
  );
}

/** The average and how many gave each number of stars. */
function Summary({ summary }) {
  return (
    <div className="flex items-center gap-5 rounded-3xl bg-white p-5 shadow-card">
      <div className="shrink-0 text-center">
        <p className="font-display text-5xl font-bold leading-none">{summary.average.toFixed(1)}</p>
        <Stars value={summary.average} className="mt-2 size-4" />
        <p className="mt-1 text-sm text-muted">{summary.count} {summary.count === 1 ? 'rating' : 'ratings'}</p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {summary.stars.map(({ stars, count }) => (
          <div key={stars} className="flex items-center gap-2 text-sm">
            <span className="w-3 text-right font-semibold">{stars}</span>
            <Star className="size-3.5 fill-gold-500 text-gold-500" aria-hidden="true" />
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-wood-100">
              <span className="block h-full rounded-full bg-gold-500" style={{ width: `${(count / summary.count) * 100}%` }} />
            </span>
            <span className="w-6 text-right tabular-nums text-muted">{count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const when = (date) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function ReviewItem({ review, showDish }) {
  return (
    <li className="rounded-3xl bg-white p-4 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <Stars value={review.rating} />
        <span className="text-sm text-muted">{when(review.createdAt)}</span>
      </div>
      {showDish && <p className="mt-1.5 font-semibold text-wood-700">{review.title}</p>}
      {review.comment && <p className="mt-1.5 whitespace-pre-line leading-snug">{review.comment}</p>}
      <p className="mt-1.5 text-sm font-semibold text-muted">— {review.customerName}</p>
    </li>
  );
}

/** "What customers say": the summary and the reviews, loaded page by page. Hidden until someone rates. */
export function ReviewsSection({ query: options, showDish = false, className = '' }) {
  const query = useInfiniteQuery(options);
  const summary = query.data?.pages[0].summary;
  if (query.isPending) return <Skeleton className={`h-36 rounded-3xl ${className}`} />;
  if (!summary?.count) return null;
  return (
    <section className={className} aria-labelledby="reviews-heading">
      <h2 id="reviews-heading" className="mb-3 scroll-mt-28 text-2xl md:text-3xl">What customers say</h2>
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[300px_1fr] md:items-start md:gap-6">
        <Summary summary={summary} />
        <div>
          <ul className="flex flex-col gap-3">
            {allOf(query, 'reviews').map((review) => <ReviewItem key={review.id} review={review} showDish={showDish} />)}
          </ul>
          <LoadMore query={query}><Skeleton className="h-24 rounded-3xl" /></LoadMore>
        </div>
      </div>
    </section>
  );
}
