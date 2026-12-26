import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Share2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { dishReviewsQuery, listingQuery } from '../api/queries.js';
import { RatingBadge, ReviewsSection } from '../components/Stars.jsx';
import { BulkLink } from '../components/BulkLink.jsx';
import { FoodPhoto } from '../components/FoodCard.jsx';
import { askedText, WantButton } from '../components/WantButton.jsx';
import { Countdown } from '../components/Countdown.jsx';
import { QuantityPicker } from '../components/QuantityPicker.jsx';
import { showToast } from '../components/toast.jsx';
import { Button, LoadError, Notice, Skeleton, VegMark } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useTitle } from '../hooks/useTitle.js';
import { useGoBack } from '../layouts/ScreenBar.jsx';
import { formatDay, formatDayTime, formatMoment, formatPrice } from '../utils/format.js';

export function FoodPage() {
  const { id } = useParams();
  const { data: listing, isPending, error, refetch } = useQuery(listingQuery(id));
  useTitle(listing?.title ?? 'Food');

  if (isPending) return <FoodPageSkeleton />;
  if (listing) return <Food key={id} listing={listing} />;
  if (error.status === 404 || error.status === 400) {
    return (
      <Notice emoji="🍽️" title="This food is gone" action={<Button to="/browse" variant="dark">See other food</Button>}>
        The cook has taken it off the menu.
      </Notice>
    );
  }
  return <LoadError error={error} retry={refetch} />;
}

function Food({ listing }) {
  return (
    <div className="pb-36 md:pb-16">
    <article className="md:mx-auto md:grid md:max-w-6xl md:grid-cols-2 md:items-start md:gap-12 md:px-6 md:pt-10">
      <Gallery listing={listing} />
      <div className="relative -mt-7 rounded-t-4xl bg-wood-50 px-5 pt-6 md:mt-0 md:p-0">
        <VegMark label="Vegetarian" withLabel />
        <div className="mt-1.5 flex items-start justify-between gap-4">
          <h1 className="text-3xl md:text-5xl">{listing.title}</h1>
          <p className="font-display text-3xl font-bold leading-tight text-wood-800 md:text-4xl">{formatPrice(listing.pricePaise)}</p>
        </div>
        {listing.rating.count > 0 && (
          <a href="#reviews-heading" className="mt-2 inline-flex items-center gap-2 underline-offset-2 hover:underline">
            <RatingBadge rating={listing.rating} className="text-base!" />
            <span className="text-sm font-semibold text-wood-700">See reviews</span>
          </a>
        )}
        <Schedule listing={listing} />
        <Ways listing={listing} />
        <p className="mt-6 whitespace-pre-line text-lg leading-relaxed">{listing.description}</p>
        <Link to={`/kitchen/${listing.seller.id}`} viewTransition
          className="tap mt-6 flex items-center gap-4 rounded-3xl bg-white p-4 shadow-card">
          <span className="grid size-13 place-items-center rounded-full bg-gold-100 text-3xl" aria-hidden="true">🧑‍🍳</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-xl font-bold leading-tight">{listing.seller.kitchenName}</span>
            <span className="text-muted">{listing.seller.city}</span>
          </span>
          <ChevronRight className="text-muted" aria-hidden="true" />
        </Link>
        <BulkLink sellerId={listing.seller.id} kitchenName={listing.seller.kitchenName} listing={listing} className="mt-3" />
        <OrderBar listing={listing} />
      </div>
    </article>
    {/* Outside the grid, so the photo that stays in view on desktop never covers it. */}
    <ReviewsSection query={dishReviewsQuery(listing.id)} className="px-5 pt-8 md:mx-auto md:max-w-6xl md:px-6 md:pt-14" />
    </div>
  );
}

function Gallery({ listing }) {
  const goBack = useGoBack('/browse');
  const [current, setCurrent] = useState(0);
  const track = useRef(null);
  const { images, title } = listing;
  const share = async () => {
    const data = { title, text: `${title} from ${listing.seller.kitchenName}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(data.url);
        showToast('Link copied 🔗');
      }
    } catch (error) {
      if (error.name !== 'AbortError') showToast('Sharing did not work on this device.');
    }
  };
  const round = 'tap grid size-12 place-items-center rounded-full bg-white text-ink shadow-card';
  return (
    <div className="relative md:sticky md:top-28">
      <div ref={track} className="scroll-row snap-mandatory! md:rounded-4xl"
        onScroll={({ currentTarget: el }) => setCurrent(Math.round(el.scrollLeft / el.clientWidth))}>
        {(images.length ? images : [null]).map((image, index) => (
          <FoodPhoto key={image?.id ?? 'none'} image={image} size="full" loading={index ? 'lazy' : 'eager'}
            alt={index ? `${title}, photo ${index + 1}` : title} className="aspect-square w-full" />
        ))}
      </div>
      <div className="safe-top absolute inset-x-3 top-3 flex justify-between">
        <button type="button" onClick={goBack} aria-label="Back" className={`${round} md:invisible`}><ArrowLeft aria-hidden="true" /></button>
        <button type="button" onClick={share} aria-label="Share" className={round}><Share2 className="size-5" aria-hidden="true" /></button>
      </div>
      {images.length > 1 && (
        <div className="absolute inset-x-0 bottom-9 flex justify-center md:bottom-3">
          {images.map((image, index) => (
            <button key={image.id} type="button" aria-label={`Photo ${index + 1}`} aria-current={index === current}
              className="grid size-8 place-items-center"
              onClick={() => track.current.scrollTo({ left: index * track.current.clientWidth, behavior: 'smooth' })}>
              <span className={`h-2.5 rounded-full bg-white shadow-card transition-all ${index === current ? 'w-6' : 'w-2.5 opacity-70'}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The three moments that matter in a pre-order, in order. */
function Schedule({ listing }) {
  const steps = [
    ['⏰', 'Order by', formatMoment(listing.orderDeadline)],
    ['🍳', 'Cooked', formatDay(listing.preparationDate)],
    listing.offersDelivery ? ['🛵', 'Delivered', formatDayTime(listing.deliveryDate, listing.deliveryTime)] : ['🏠', 'Pick up', formatDayTime(listing.deliveryDate, listing.deliveryTime)],
  ];
  return (
    <>
      <ol className="mt-5 grid grid-cols-3 rounded-3xl bg-white px-2 py-4 shadow-card">
        {steps.map(([emoji, label, value], index) => (
          <li key={label} className="relative flex flex-col items-center px-1 text-center">
            {index > 0 && <span className="absolute right-1/2 top-5.5 h-0.5 w-full bg-wood-200" aria-hidden="true" />}
            <span className="relative z-10 grid size-11 place-items-center rounded-full bg-wood-100 text-2xl" aria-hidden="true">{emoji}</span>
            <span className="mt-1.5 text-sm text-muted">{label}</span>
            <span className="font-semibold leading-tight">{value}</span>
          </li>
        ))}
      </ol>
      <Countdown deadline={listing.orderDeadline} className="mt-3" />
    </>
  );
}

const BAR = `safe-bottom fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-white shadow-bar
  md:static md:mt-6 md:rounded-3xl md:shadow-card`;

function OrderBar({ listing }) {
  const { user } = useAuth();
  const [quantity, setQuantity] = useState(1);
  const left = listing.quantityAvailable;

  if (!listing.isOrderable) {
    return (
      <div className={BAR}>
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="leading-tight">
            <p className="font-display text-xl font-bold">{left > 0 ? 'Orders have closed' : 'Sold out'}</p>
            {listing.wantCount > 0 && <p className="text-sm text-muted">{askedText(listing.wantCount)}</p>}
          </div>
          {user && user.id === listing.seller.id
            ? <Button to={`/seller/food/new?copy=${listing.id}`} variant="dark">Sell it again</Button>
            : <WantButton listing={listing} />}
        </div>
      </div>
    );
  }

  if (user && user.id === listing.seller.id) {
    return (
      <div className={BAR}>
        <div className="flex items-center justify-between gap-4 p-4">
          <p className="font-display text-xl font-bold">This is your food 👩‍🍳</p>
          <Button to={`/seller/food/${listing.id}`} variant="dark">Manage</Button>
        </div>
      </div>
    );
  }

  const checkout = `/checkout/${listing.id}?quantity=${quantity}`;
  return (
    <div className={BAR}>
      <div className="flex items-center gap-3 p-4">
        <QuantityPicker value={quantity} max={left} onChange={setQuantity} />
        <Button className="flex-1 justify-between! px-4!" to={user ? checkout : `/login?next=${encodeURIComponent(checkout)}`}>
          <span>Pre-order</span><span>{formatPrice(listing.pricePaise * quantity)}</span>
        </Button>
      </div>
      <p className="-mt-2 px-4 pb-3 text-sm text-muted">
        {left <= 10 && <strong className="text-clay-600">Only {left} left. </strong>}
        {{ both: 'Choose delivery or pickup at checkout.', delivery: 'Delivery is added at checkout.', pickup: 'Pickup only, with no delivery charge.' }[ways(listing)]}
      </p>
    </div>
  );
}

/** Which ways of getting the food this kitchen offers. */
const ways = ({ offersDelivery, offersPickup }) => (offersDelivery && offersPickup ? 'both' : offersPickup ? 'pickup' : 'delivery');

function Ways({ listing }) {
  const options = [
    listing.offersDelivery && ['🛵', 'Home delivery', 'A delivery charge is added at checkout.'],
    listing.offersPickup && ['🏠', `Pick up in ${listing.seller.city}`, 'No delivery charge. You get the address after paying.'],
  ].filter(Boolean);
  return (
    <ul className="mt-5 flex flex-col gap-2">
      {options.map(([emoji, title, note]) => (
        <li key={title} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-card">
          <span className="text-2xl" aria-hidden="true">{emoji}</span>
          <span className="leading-tight"><strong className="block">{title}</strong><span className="text-sm text-muted">{note}</span></span>
        </li>
      ))}
    </ul>
  );
}

const FoodPageSkeleton = () => (
  <div className="md:mx-auto md:grid md:max-w-6xl md:grid-cols-2 md:gap-12 md:px-6 md:pt-10" aria-busy="true" aria-label="Loading food">
    <Skeleton className="aspect-square w-full rounded-none md:rounded-4xl" />
    <div className="flex flex-col gap-4 p-5 md:p-0">
      <Skeleton className="h-10 w-3/4" /><Skeleton className="h-28" /><Skeleton className="h-24" />
    </div>
  </div>
);
