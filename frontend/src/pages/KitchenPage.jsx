import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { browseQuery, kitchenReviewsQuery, pastFoodQuery, sellerQuery } from '../api/queries.js';
import { RatingBadge, ReviewsSection } from '../components/Stars.jsx';
import { BulkLink } from '../components/BulkLink.jsx';
import { SoldOutFood } from '../components/SoldOutFood.jsx';
import { FoodGrid, FoodGridSkeleton } from '../components/FoodCard.jsx';
import { Button, LoadError, Notice, Skeleton } from '../components/ui.jsx';
import { useTitle } from '../hooks/useTitle.js';
import { ScreenBar } from '../layouts/ScreenBar.jsx';

const since = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });

export function KitchenPage() {
  const { id } = useParams();
  const seller = useQuery(sellerQuery(id));
  useTitle(seller.data?.kitchenName ?? 'Kitchen');
  const gone = seller.error?.status === 404 || seller.error?.status === 400;
  return (
    <>
      <ScreenBar title="Kitchen" fallback="/kitchens" />
      {gone && (
        <Notice emoji="🚪" title="This kitchen is closed" action={<Button to="/browse" variant="dark">See other food</Button>}>
          It is no longer on Mane Ruchi.
        </Notice>
      )}
      {seller.isError && !gone && <LoadError error={seller.error} retry={seller.refetch} />}
      {!seller.isError && (
        <>
          <Intro seller={seller.data} />
          <Menu sellerId={id} />
        </>
      )}
    </>
  );
}

function Intro({ seller }) {
  return (
    <div className="rounded-b-4xl bg-wood-800 px-5 pb-8 pt-2 text-white md:rounded-none md:py-14">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-4 md:px-6">
        <span className="grid size-20 shrink-0 place-items-center rounded-full bg-gold-100 text-5xl md:size-28 md:text-6xl" aria-hidden="true">🧑‍🍳</span>
        {seller ? (
          <>
            <div className="flex-1">
              <h1 className="text-3xl md:text-5xl">{seller.kitchenName}</h1>
              <p className="text-wood-100">{seller.city} · Cooking since {since.format(new Date(seller.sellingSince))}</p>
              <RatingBadge rating={seller.rating} dark className="mt-1 text-base!" />
            </div>
            {seller.description && <p className="w-full max-w-3xl text-lg leading-snug">{seller.description}</p>}
            <BulkLink sellerId={seller.id} kitchenName={seller.kitchenName} tone="dark" className="w-full max-w-md" />
          </>
        ) : <Skeleton className="h-16 w-56 opacity-20" />}
      </div>
    </div>
  );
}

function Menu({ sellerId }) {
  const food = useInfiniteQuery(browseQuery({ sellerId }));
  const listings = food.data?.pages.flatMap((page) => page.listings) ?? [];
  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 md:px-6 md:pt-10">
      <h2 className="mb-3 text-xl md:mb-5 md:text-3xl">On the menu</h2>
      {food.isPending && <FoodGridSkeleton />}
      {food.isError && !listings.length && <LoadError error={food.error} retry={food.refetch} />}
      {food.isSuccess && !listings.length && <Notice emoji="😴" title="Nothing cooking right now">Check back in a day or two.</Notice>}
      <FoodGrid listings={listings} />
      {food.hasNextPage && (
        <Button variant="outline" className="mt-5 w-full md:w-auto" busy={food.isFetchingNextPage} onClick={() => food.fetchNextPage()}>Show more</Button>
      )}
      <PastFood sellerId={sellerId} />
      <ReviewsSection query={kitchenReviewsQuery(sellerId)} showDish className="mt-10" />
    </section>
  );
}

/** Sold-out food, so that customers can tell the cook what to make again. */
function PastFood({ sellerId }) {
  const { data: listings } = useQuery(pastFoodQuery(sellerId));
  if (!listings?.length) return null;
  return (
    <section className="mt-10">
      <h2 className="text-xl md:text-3xl">Sold out · ask for it again 🙋</h2>
      <p className="mb-3 mt-1 text-muted md:mb-5 md:text-lg">Tap the button, and we tell you as soon as the kitchen makes it again.</p>
      <SoldOutFood listings={listings} />
    </section>
  );
}
