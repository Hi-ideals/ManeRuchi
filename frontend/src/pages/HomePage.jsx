import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { withQuery } from '../api/client.js';
import { homeQuery, listingsQuery, soldOutQuery } from '../api/queries.js';
import { Categories } from '../components/Categories.jsx';
import { DayStrip } from '../components/DayStrip.jsx';
import { DeliverTo, useDeliveryPin } from '../components/DeliverTo.jsx';
import { FoodCard, FoodGrid, FoodGridSkeleton } from '../components/FoodCard.jsx';
import { InstallCard } from '../components/InstallCard.jsx';
import { MealPicture } from '../components/MealPicture.jsx';
import { Reveal } from '../components/Reveal.jsx';
import { SoldOutFood } from '../components/SoldOutFood.jsx';
import { SearchField } from '../components/SearchField.jsx';
import { Button, LoadError, Notice, Skeleton } from '../components/ui.jsx';
import { Logo } from '../layouts/Logo.jsx';
import { NotificationBell } from '../layouts/NotificationBell.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useIsMobile } from '../hooks/device.js';
import { useTitle } from '../hooks/useTitle.js';
import { firstName } from '../utils/format.js';

export function HomePage() {
  useTitle('');
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const deliverTo = useDeliveryPin();
  const closing = useQuery(listingsQuery({ sort: 'closing', pageSize: 8, deliverTo }));
  const newest = useQuery(listingsQuery({ sort: 'newest', pageSize: 12, deliverTo }));
  const browse = (params) => navigate(withQuery('/browse', params), { viewTransition: true });

  return (
    <>
      {isMobile ? <PhoneHero /> : <DesktopHero onSearch={(q) => browse({ q })} />}

      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 md:gap-14 md:px-6">
        <section className="relative -mt-16 rounded-3xl bg-white p-4 shadow-card md:-mt-14 md:p-7">
          <h2 className="text-xl md:text-2xl">When do you want to eat?</h2>
          <DayStrip className="-mx-4 mt-3 scroll-px-4 px-4 md:-mx-7 md:scroll-px-7 md:px-7" onChange={(day) => browse({ day })} />
        </section>

        <InstallCard />

        <Reveal><Categories /></Reveal>

        {newest.isError && <LoadError error={newest.error} retry={newest.refetch} />}
        {newest.data?.total === 0 && <NothingYet deliverTo={deliverTo} />}

        {(closing.isPending || closing.data?.total > 0) && (
          <section>
            <Reveal><SectionTitle to="/browse?sort=closing">Closing soon ⏰</SectionTitle></Reveal>
            <div className="scroll-row -mx-4 mt-3 scroll-px-4 gap-4 px-4 pb-6 md:-mx-6 md:scroll-px-6 md:gap-6 md:px-6">
              {closing.isPending
                ? [1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-76 w-64 rounded-3xl" />)
                : closing.data.listings.map((listing, index) => (
                  <Reveal key={listing.id} index={index % 4} className="flex">
                    <FoodCard listing={listing} className="w-64 md:w-72" />
                  </Reveal>
                ))}
            </div>
          </section>
        )}

        {(newest.isPending || newest.data?.total > 0) && (
          <section className="-mt-6">
            <Reveal><SectionTitle to="/browse?sort=newest">Fresh from the kitchens 🍳</SectionTitle></Reveal>
            <div className="mt-3 md:mt-5">
              {newest.isPending ? <FoodGridSkeleton /> : <FoodGrid listings={newest.data.listings} />}
            </div>
          </section>
        )}

        <Reveal><SoldOut deliverTo={deliverTo} /></Reveal>

        <Reveal><HowItWorks /></Reveal>
      </div>
    </>
  );
}

/** Sold-out food from every kitchen: customers ask for it, and hear when it is back. */
function SoldOut({ deliverTo }) {
  const { data: listings } = useQuery(soldOutQuery({ deliverTo }));
  if (!listings?.length) return null;
  return (
    <section>
      <SectionTitle to="/kitchens" link="All kitchens">Sold out · ask for it again 🙋</SectionTitle>
      <p className="mb-3 mt-1 text-muted md:mb-5 md:text-lg">Missed it? Tap the button, and we tell you as soon as the kitchen makes it again.</p>
      <SoldOutFood listings={listings} showKitchen />
    </section>
  );
}

/** The headline, the same on phones and desktops: each part on its own line, never broken. */
const Tagline = ({ className = '' }) => (
  <h1 className={`leading-[1.04]! ${className}`}>
    <span className="hero-rise block whitespace-nowrap">Order now.</span>
    <span className="hero-rise block whitespace-nowrap text-gold-400" style={{ '--i': 1 }}>Homemade meals,</span>
    <span className="hero-rise block whitespace-nowrap" style={{ '--i': 2 }}>made with love.</span>
  </h1>
);

function PhoneHero() {
  const { user } = useAuth();
  // The drawing sits beside the words, so they leave it room. A photo goes below them.
  const hasPhoto = Boolean(useQuery(homeQuery()).data?.heroImage);
  return (
    <header className="safe-top relative overflow-hidden rounded-b-4xl border-b-4 border-gold-400 bg-wood-800 px-4 pb-22 text-white">
      <MealPicture photoClass={null} drawingClass="absolute -right-24 top-20 w-64" />
      <div className="relative">
        <div className="flex items-center justify-between pt-2"><Logo /><div className="flex items-center"><DeliverTo /><NotificationBell /></div></div>
        <p className="mt-4 text-lg">{user ? `Namaste, ${firstName(user.fullName)} 🙏` : 'Namaste 🙏'}</p>
        <Tagline className={`mt-1 text-[clamp(2.1rem,10.4vw,2.9rem)] ${hasPhoto ? '' : 'max-w-60'}`} />
        <p className="mt-2.5 text-lg font-medium text-wood-100"><span className="text-gold-400">100%</span> vegetarian 🌿</p>
        {/* A photo goes under the words, whole: beside them it would cover them. */}
        <MealPicture photoClass="mt-3 w-full" drawingClass={null} />
        <Link to="/browse?focus=1" viewTransition className="tap mt-4 flex h-13 items-center gap-3 rounded-2xl bg-white px-4 text-lg text-muted">
          <Search className="size-5" aria-hidden="true" /> Search dosa, biryani, a kitchen…
        </Link>
      </div>
    </header>
  );
}

function DesktopHero({ onSearch }) {
  return (
    <section className="overflow-hidden border-b-4 border-gold-400 bg-wood-800 text-white">
      <div className="mx-auto grid max-w-7xl grid-cols-[1.05fr_1fr] items-center gap-8 px-6 pb-28 pt-12">
        <div>
          <Tagline className="text-5xl lg:text-7xl" />
          <p className="hero-rise mt-5 max-w-lg text-xl text-wood-100" style={{ '--i': 3 }}>
            Cooks in your neighbourhood post the vegetarian food they are making. Pick a day, order ahead, and it comes to your door.
          </p>
          <div className="hero-rise" style={{ '--i': 4 }}>
            <SearchField value="" onSearch={(q) => q && onSearch(q)} className="mt-8 max-w-lg" />
          </div>
        </div>
        <MealPicture photoClass="hero-plate mx-auto w-full max-w-xl" drawingClass="hero-plate w-[115%]" />
      </div>
    </section>
  );
}

const SectionTitle = ({ to, link = 'See all', children }) => (
  <div className="flex items-center justify-between gap-4">
    <h2 className="text-xl md:text-3xl">{children}</h2>
    <Link to={to} viewTransition className="-mr-1 flex min-h-11 items-center whitespace-nowrap font-semibold text-wood-700">
      {link} <ChevronRight className="size-5" aria-hidden="true" />
    </Link>
  </div>
);

function NothingYet({ deliverTo }) {
  const { user } = useAuth();
  return (
    <Notice emoji="🍽️" title={deliverTo ? `No food near ${deliverTo} yet` : 'No food is listed yet'}
      action={<Button to={user ? '/seller' : '/register?next=/seller'} variant="dark">Sell your food</Button>}>
      {deliverTo ? 'Try another PIN code, or check again tomorrow.' : 'Love to cook? Be the first kitchen on Mane Ruchi.'}
    </Notice>
  );
}

const STEPS = [
  ['🗓️', 'Pick a day', 'See what home cooks are making today, tomorrow, or next week.'],
  ['💳', 'Order ahead and pay', 'Pay online when you order. The cook makes just what was ordered.'],
  ['🛵', 'Get it at your door', 'Give the delivery partner your 4-digit code, and enjoy.'],
];

function HowItWorks() {
  return (
    <section className="rounded-4xl bg-wood-100 p-6 md:p-12">
      <h2 className="text-2xl md:text-3xl">How it works</h2>
      <ol className="mt-5 grid gap-5 md:mt-8 md:grid-cols-3 md:gap-10">
        {STEPS.map(([emoji, title, text]) => (
          <li key={title} className="flex gap-4 md:block">
            <span className="text-4xl md:text-5xl" aria-hidden="true">{emoji}</span>
            <div className="md:mt-3">
              <h3 className="text-lg md:text-2xl">{title}</h3>
              <p className="leading-snug text-muted md:text-lg">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
