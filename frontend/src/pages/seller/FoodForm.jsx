import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Rocket, Save, Sparkles, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useRefreshMine } from '../../api/mine.js';
import { homeQuery } from '../../api/queries.js';
import { kitchenQuery, publishListing, saveListing, savePhotos } from '../../api/seller.js';
import { DayStrip } from '../../components/DayStrip.jsx';
import { PHOTO_RULES, PhotoButton } from '../../components/PhotoButton.jsx';
import { showToast } from '../../components/toast.jsx';
import { Button, Card, Chip, Field, FormError } from '../../components/ui.jsx';
import { useForm } from '../../hooks/useForm.js';
import { usePreview } from '../../hooks/usePreview.js';
import { addDays, dayFromNow, formatPrice, fromIndiaTime, toIndiaTime } from '../../utils/format.js';

const MAX_PHOTOS = 5;

/** The evening before cooking, or the latest sensible time when that has passed. */
function usualDeadline(cookingDay) {
  const choices = [`${addDays(cookingDay, -1)}T20:00`, `${cookingDay}T06:00`, `${cookingDay}T12:00`, `${cookingDay}T23:00`];
  return choices.find((time) => new Date(fromIndiaTime(time)) > Date.now() + 3_600_000) ?? choices.at(-1);
}

function startValues(source, isCopy) {
  const deliveryDate = isCopy || !source ? dayFromNow(1) : source.deliveryDate;
  const daysBefore = source && source.preparationDate < source.deliveryDate ? 1 : 0;
  const preparationDate = isCopy || !source ? addDays(deliveryDate, -daysBefore) : source.preparationDate;
  return {
    title: source?.title ?? '',
    description: source?.description ?? '',
    categoryId: source?.categoryId ?? null,
    offersDelivery: source?.offersDelivery ?? true,
    offersPickup: source?.offersPickup ?? false,
    rupees: source ? String(source.pricePaise / 100) : '',
    quantity: source ? String(source.quantityTotal) : '',
    preparationDate,
    deliveryDate,
    deliveryTime: source?.deliveryTime ?? '13:00',
    deadline: isCopy || !source ? usualDeadline(preparationDate) : toIndiaTime(source.orderDeadline),
  };
}

let lastKey = 0;
const newPhoto = (file) => ({ key: `new-${(lastKey += 1)}`, file });

/** The main save button: big, with a soft gold glow, and lifting a little under the pointer. */
const SAVE = 'min-h-14 gap-2.5 text-xl shadow-lg shadow-gold-400/40 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-gold-400/50 transition-all';

export function FoodForm({ listing = null, copy = null, copiedPhotos = [] }) {
  const navigate = useNavigate();
  const refresh = useRefreshMine();
  const [photos, setPhotos] = useState(() => [
    ...(listing?.images ?? []).map((image) => ({ key: image.id, id: image.id, url: image.thumbUrl })),
    ...copiedPhotos.map(newPhoto),
  ]);
  // What is saved so far, so that trying again after a failure continues the same food.
  const savedId = useRef(listing?.id);
  const shouldPublish = useRef(false);
  const deadlineChosen = useRef(Boolean(listing));
  const isNew = !listing;
  const isOnSale = listing?.status === 'PUBLISHED';
  const hasOrders = Boolean(listing) && listing.quantityTotal > listing.quantityAvailable;

  const form = useForm(startValues(listing ?? copy, Boolean(copy)), async (values) => {
    try {
      let saved = await saveListing(savedId.current, {
        title: values.title,
        description: values.description,
        foodType: 'VEG',
        categoryId: values.categoryId,
        offersDelivery: values.offersDelivery,
        offersPickup: values.offersPickup,
        // Customers who asked for the earlier food are told when this one goes on sale.
        ...(!savedId.current && copy && { copiedFromId: copy.id }),
        pricePaise: Math.round(Number(values.rupees) * 100),
        quantity: Number(values.quantity),
        preparationDate: values.preparationDate,
        deliveryDate: values.deliveryDate,
        deliveryTime: values.deliveryTime,
        orderDeadline: fromIndiaTime(values.deadline),
      });
      savedId.current = saved.id;
      saved = await savePhotos(saved, photos, (done, id) =>
        setPhotos((all) => all.map((photo) => (photo.key === done.key ? { ...photo, id } : photo))));
      if (shouldPublish.current) await publishListing(saved.id);
    } finally {
      refresh();
    }
    showToast(shouldPublish.current ? 'Your food is on sale 🎉' : 'Saved ✅');
    navigate('/seller/food', { replace: true, viewTransition: true });
  });

  const { values, set } = form;
  const setDates = (dates) => {
    const next = { ...values, ...dates };
    set('deliveryDate', next.deliveryDate);
    set('preparationDate', next.preparationDate);
    if (!deadlineChosen.current) set('deadline', usualDeadline(next.preparationDate), 'orderDeadline');
  };
  const cooksBefore = values.preparationDate < values.deliveryDate;
  // Food for today can only be cooked today, because yesterday is over.
  const isToday = values.deliveryDate === dayFromNow(0);
  const submitAs = (publish) => ({ type: 'submit', onClick: () => { shouldPublish.current = publish; } });

  return (
    <form {...form.formProps} className="flex flex-col gap-5">
      <Photos photos={photos} setPhotos={setPhotos} error={form.error('images')} />

      <Card className="flex flex-col gap-4">
        <Field label="What are you cooking?" maxLength={100} placeholder="Masala Dosa with Chutney" autoCapitalize="words" {...form.field('title')} />
        <Field label="Tell people about it" multiline maxLength={2000} placeholder="What is in it, how spicy it is, how it is packed…" {...form.field('description')} />
        <Categories value={values.categoryId} onChange={(id) => set('categoryId', id)} />
      </Card>

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price for one (₹)" inputMode="decimal" placeholder="80" {...form.field('rupees')} error={form.error('pricePaise')}
            onChange={(event) => set('rupees', event.target.value.replace(/[^\d.]/g, ''), 'pricePaise')} />
          <Field label="How many?" inputMode="numeric" placeholder="20" {...form.field('quantity')}
            onChange={(event) => set('quantity', event.target.value.replace(/\D/g, ''))} />
        </div>
        <Earning rupees={values.rupees} quantity={values.quantity} />
      </Card>

      <Card>
        <fieldset>
          <legend className="font-semibold">How can customers get it?</legend>
          <p className="mb-3 text-sm text-muted">Choose one or both.</p>
          <div className="grid grid-cols-2 gap-3">
            {[['offersDelivery', '🛵', 'Delivery', 'A partner brings it'], ['offersPickup', '🏠', 'Pickup', 'They collect it from you']].map(([name, emoji, label, note]) => (
              <label key={name} className="tap flex cursor-pointer flex-col items-center rounded-2xl border-2 border-line p-3 text-center has-checked:border-wood-700 has-checked:bg-wood-50 has-focus-visible:outline-3 has-focus-visible:outline-clay-500">
                <input type="checkbox" name={name} className="sr-only" checked={values[name]} onChange={(event) => set(name, event.target.checked, 'offersDelivery')} />
                <span className="text-3xl" aria-hidden="true">{emoji}</span>
                <span className="font-display text-lg font-bold">{label} {values[name] && '✓'}</span>
                <span className="text-sm text-muted">{note}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {form.error('offersDelivery') && <p className="mt-2 text-sm font-medium text-clay-600">{form.error('offersDelivery')}</p>}
        {values.offersPickup && (
          <p className="mt-3 rounded-2xl bg-wood-50 px-4 py-3 text-sm leading-snug">
            Only customers who have paid see your pickup address and phone number. They show you a 4-digit code when they collect the food.
          </p>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <fieldset disabled={hasOrders} className="min-w-0 disabled:opacity-50">
          <legend className="mb-2 font-semibold">{values.offersDelivery ? 'Delivery day' : 'Pickup day'}</legend>
          <DayStrip days={30} withAnyDay={false} value={values.deliveryDate} className="-mx-5 scroll-px-5 px-5"
            onChange={(day) => setDates({ deliveryDate: day, preparationDate: cooksBefore && day !== dayFromNow(0) ? addDays(day, -1) : day })} />
          {form.error('deliveryDate') && <p className="mt-1.5 text-sm font-medium text-clay-600">{form.error('deliveryDate')}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Cooking day">
            <span className="mr-1 font-semibold">Cooked</span>
            <Chip selected={!cooksBefore} onClick={() => setDates({ preparationDate: values.deliveryDate })}>Same day</Chip>
            <Chip selected={cooksBefore} disabled={isToday} className="disabled:opacity-40" onClick={() => setDates({ preparationDate: addDays(values.deliveryDate, -1) })}>Day before</Chip>
          </div>
          <Field label={values.offersDelivery ? 'Delivery time' : 'Pickup time'} type="time" className="mt-5 max-w-56"
            hint={values.offersDelivery ? 'Customers and the delivery partner see this time.' : 'Customers see this time.'}
            {...form.field('deliveryTime')} />
        </fieldset>
        {hasOrders && <p className="text-sm text-muted">Customers have ordered already, so the days and time cannot change.</p>}
        <Field label="Take orders until" type="datetime-local" {...form.field('deadline')} error={form.error('orderDeadline')}
          hint="After this time you know exactly how much to cook."
          onChange={(event) => { deadlineChosen.current = true; set('deadline', event.target.value, 'orderDeadline'); }} />
      </Card>

      <FormError>{form.message}</FormError>
      <div className="flex flex-col gap-2 rounded-3xl bg-white p-3 shadow-card md:flex-row-reverse md:items-center md:p-3.5">
        {isOnSale
          ? (
            <>
              <Button {...submitAs(false)} busy={form.busy} className={`${SAVE} md:min-w-72`}>
                {!form.busy && <CircleCheck className="size-6" aria-hidden="true" />} Save changes
              </Button>
              <p className="hidden flex-1 items-center gap-2 pl-2 text-muted md:flex">
                <Sparkles className="size-5 shrink-0 text-gold-500" aria-hidden="true" /> Customers see your changes at once.
              </p>
            </>
          )
          : (
            <>
              <Button {...submitAs(true)} busy={form.busy} className={`${SAVE} md:flex-1`}>
                {!form.busy && <Rocket className="size-6" aria-hidden="true" />} Put on sale
              </Button>
              <Button {...submitAs(false)} variant="outline" disabled={form.busy} className="min-h-14 gap-2.5 text-xl md:flex-1">
                <Save className="size-5" aria-hidden="true" /> {isNew ? 'Save for later' : 'Only save'}
              </Button>
            </>
          )}
      </div>
    </form>
  );
}

function Photos({ photos, setPhotos, error }) {
  const [cover, ...others] = photos;
  const remove = (key) => setPhotos((all) => all.filter((photo) => photo.key !== key));
  const makeCover = (chosen) => setPhotos((all) => [chosen, ...all.filter((photo) => photo.key !== chosen.key)]);
  return (
    <Card>
      <h2 className="text-xl">Photos 📸</h2>
      <p className="mt-0.5 leading-snug text-muted">A bright photo from above sells best. {PHOTO_RULES}</p>
      {cover && (
        <div className="mt-4 grid grid-cols-4 gap-2">
          <Photo photo={cover} onRemove={remove} className="col-span-2 row-span-2">
            <span className="absolute bottom-2 left-2 rounded-lg bg-gold-400 px-2 text-sm font-bold">Main photo</span>
          </Photo>
          {others.map((photo) => <Photo key={photo.key} photo={photo} onRemove={remove} onPick={makeCover} />)}
        </div>
      )}
      {others.length > 0 && <p className="mt-2 text-sm text-muted">Tap a small photo to make it the main one.</p>}
      {error && <p className="mt-2 font-medium text-clay-600">{error}</p>}
      {photos.length < MAX_PHOTOS && (
        <PhotoButton variant={cover ? 'outline' : 'primary'} className="mt-4 w-full"
          onPick={(file) => setPhotos((all) => [...all, newPhoto(file)].slice(0, MAX_PHOTOS))}>
          {cover ? `Add another (${photos.length} of ${MAX_PHOTOS})` : 'Add a photo'}
        </PhotoButton>
      )}
    </Card>
  );
}

function Photo({ photo, onPick, onRemove, className = '', children }) {
  // A saved photo has an address. A new one is shown from the file until it is uploaded.
  const preview = usePreview(photo.file);
  const src = photo.url ?? preview;
  const picture = src
    ? <img src={src} alt="" className="aspect-square w-full rounded-2xl bg-wood-100 object-cover" />
    : <span className="block aspect-square w-full rounded-2xl bg-wood-100" />;
  return (
    <div className={`relative ${className}`}>
      {onPick
        ? <button type="button" aria-label="Make this the main photo" className="block w-full" onClick={() => onPick(photo)}>{picture}</button>
        : picture}
      {children}
      <button type="button" aria-label="Remove photo" onClick={() => onRemove(photo.key)}
        className="absolute right-0 top-0 grid size-11 place-items-center">
        <span className="grid size-7 place-items-center rounded-full bg-ink text-white"><X className="size-4" aria-hidden="true" /></span>
      </button>
    </div>
  );
}

function Categories({ value, onChange }) {
  const { data } = useQuery(homeQuery());
  if (!data?.categories.length) return null;
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Kind of food</legend>
      <div className="flex flex-wrap gap-2">
        {data.categories.map(({ id, name, emoji }) => (
          <Chip key={id} selected={value === id} onClick={() => onChange(value === id ? null : id)}>
            <span aria-hidden="true">{emoji}</span> {name}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

/** What the seller gets after the platform's share, so there are no surprises later. */
function Earning({ rupees, quantity }) {
  const { data } = useQuery(kitchenQuery());
  const price = Math.round(Number(rupees) * 100);
  if (!data || !(price > 0)) return null;
  const earn = (count) => price * count - Math.round((price * count * data.commissionBps) / 10_000);
  const count = Number(quantity);
  return (
    <p className="mt-4 rounded-2xl bg-leaf-50 px-4 py-3 leading-snug text-leaf-700">
      You earn <strong>{formatPrice(earn(1))}</strong> for each one, after {data.commissionBps / 100}% commission
      {count > 1 && <>, and <strong>{formatPrice(earn(count))}</strong> if you sell all {count}</>}.
    </p>
  );
}
