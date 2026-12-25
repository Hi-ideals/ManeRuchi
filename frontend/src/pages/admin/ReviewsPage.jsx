import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listQuery, removeReview } from '../../api/admin.js';
import { useChange } from '../../api/mine.js';
import { allOf } from '../../api/paged.js';
import { ListTools } from '../../components/admin.jsx';
import { LoadMore } from '../../components/LoadMore.jsx';
import { Stars } from '../../components/Stars.jsx';
import { ConfirmButton, LoadError, Notice, Skeleton } from '../../components/ui.jsx';
import { useFilters } from '../../hooks/useFilters.js';
import { useTitle } from '../../hooks/useTitle.js';
import { TabPage } from '../../layouts/Page.jsx';
import { formatMoment } from '../../utils/format.js';

const CHOICES = [['', 'All'], ['1', '1 ★'], ['2', '2 ★'], ['3', '3 ★'], ['4', '4 ★'], ['5', '5 ★']];

/** Every customer review, newest first, so that rude or false ones can be removed. */
export function ReviewsPage() {
  useTitle('Reviews');
  const [{ rating }, change] = useFilters('rating');
  const query = useInfiniteQuery(listQuery('reviews', { rating: rating || undefined }));
  const reviews = allOf(query, 'reviews');
  return (
    <TabPage title="Reviews" width="max-w-4xl">
      <ListTools options={CHOICES} value={rating ?? ''} onChoose={(next) => change({ rating: next })} />
      {query.isPending && <Skeleton className="h-32 rounded-3xl" />}
      {query.isError && !reviews.length && <LoadError error={query.error} retry={query.refetch} />}
      {query.isSuccess && !reviews.length && <Notice emoji="⭐" title="No reviews yet">Customers rate food after it reaches them.</Notice>}
      <ul className="flex flex-col gap-3">
        {reviews.map((review) => <Review key={review.id} review={review} />)}
      </ul>
      <LoadMore query={query} />
    </TabPage>
  );
}

function Review({ review }) {
  const remove = useChange(() => removeReview(review.id), 'Review removed');
  return (
    <li className="rounded-3xl bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Stars value={review.rating} className="size-5" />
        <span className="text-sm text-muted">{formatMoment(review.createdAt)}</span>
      </div>
      <p className="mt-1.5 font-semibold">
        <Link to={`/food/${review.listingId}`} className="underline-offset-2 hover:underline">{review.title}</Link>
        <span className="font-normal text-muted"> · {review.seller.kitchenName}</span>
      </p>
      {review.comment
        ? <p className="mt-1 whitespace-pre-line leading-snug">{review.comment}</p>
        : <p className="mt-1 text-muted">No words, only stars.</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="text-sm text-muted">
          By <Link to={`/admin/users/${review.customer.id}`} className="font-semibold text-wood-700 hover:underline">{review.customer.name}</Link>
          {' · '}<Link to={`/admin/orders/${review.orderId}`} className="hover:underline">Open the order</Link>
        </span>
        <ConfirmButton className="min-h-11! text-base!" disabled={remove.isPending} confirm="Tap again to remove"
          onConfirm={() => remove.mutate()}>Remove review</ConfirmButton>
      </div>
    </li>
  );
}
