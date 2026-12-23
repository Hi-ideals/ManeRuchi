import { useQuery } from '@tanstack/react-query';
import { CirclePlay, CircleStop, Eye, ReceiptText, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { closeListing, deleteListing, ownListingQuery, publishListing } from '../../api/seller.js';
import { useChange } from '../../api/mine.js';
import { ListingPill } from '../../components/ListingPill.jsx';
import { Button, Card, ConfirmButton, FormError, LoadError, Skeleton } from '../../components/ui.jsx';
import { useTitle } from '../../hooks/useTitle.js';
import { Page } from '../../layouts/Page.jsx';
import { FoodForm } from './FoodForm.jsx';

/** New food, or a copy of earlier food with `?copy=<id>`. */
export function NewFoodPage() {
  useTitle('Add food');
  const copyId = useSearchParams()[0].get('copy');
  const copy = useQuery({ ...ownListingQuery(copyId), enabled: Boolean(copyId) });
  const photos = useQuery({
    queryKey: ['mine', 'seller', 'copied-photos', copyId],
    // A photo that cannot be fetched is left out, so the rest of the food can still be copied.
    queryFn: async () => (await Promise.allSettled(copy.data.images.map(async ({ url }, index) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('A photo could not be copied.');
      return new File([await response.blob()], `photo-${index}.webp`, { type: 'image/webp' });
    }))).filter(({ status }) => status === 'fulfilled').map(({ value }) => value),
    enabled: Boolean(copy.data),
    staleTime: Infinity,
  });
  const error = copy.error ?? photos.error;
  const isReady = !copyId || (copy.data && photos.data);
  return (
    <Page title={copyId ? 'Sell it again' : 'Add food'} fallback="/seller/food">
      {error && <LoadError error={error} retry={copy.error ? copy.refetch : photos.refetch} />}
      {!error && (isReady
        ? <FoodForm copy={copy.data} copiedPhotos={photos.data} />
        : <Skeleton className="h-120 rounded-3xl" />)}
    </Page>
  );
}

export function EditFoodPage() {
  useTitle('Edit food');
  const { id } = useParams();
  const { data: listing, error, isPending, refetch } = useQuery(ownListingQuery(id));
  return (
    <Page title="Edit food" fallback="/seller/food">
      {isPending && <Skeleton className="h-120 rounded-3xl" />}
      {error && !listing && <LoadError error={error} retry={refetch} />}
      {listing && (
        <div className="flex flex-col gap-5">
          <Overview listing={listing} />
          {listing.status !== 'REMOVED' && <FoodForm key={listing.id} listing={listing} />}
        </div>
      )}
    </Page>
  );
}

function Overview({ listing }) {
  const navigate = useNavigate();
  const publish = useChange(publishListing, 'On sale again 🎉');
  const close = useChange(closeListing, 'No new orders will come in');
  const remove = useChange(deleteListing, 'Draft deleted');
  const { id, status } = listing;
  const sold = listing.quantityTotal - listing.quantityAvailable;
  const busy = publish.isPending || close.isPending || remove.isPending;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-2xl">{listing.title}</h2>
        <ListingPill listing={listing} />
      </div>
      {status === 'REMOVED' && <FormError>The admin removed this food. Reason: {listing.removalReason}</FormError>}
      {status !== 'DRAFT' && <SoldBar sold={sold} total={listing.quantityTotal} />}
      <div className="mt-1 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {status !== 'DRAFT' && <ActionTile Icon={ReceiptText} to={`/seller/orders?listing=${id}`}>See orders</ActionTile>}
        {status === 'PUBLISHED' && <ActionTile Icon={Eye} to={`/food/${id}`}>See it as a customer</ActionTile>}
        {status !== 'DRAFT' && status !== 'REMOVED' && <ActionTile Icon={RotateCcw} to={`/seller/food/new?copy=${id}`}>Sell it again</ActionTile>}
        {status === 'CLOSED' && (
          <ActionTile Icon={CirclePlay} tone="main" disabled={busy} onClick={() => publish.mutate(id)}>Open for orders</ActionTile>
        )}
        {status === 'PUBLISHED' && (
          <DangerTile Icon={CircleStop} disabled={busy} confirm="Tap again to stop" onConfirm={() => close.mutate(id)}>Stop new orders</DangerTile>
        )}
        {status === 'DRAFT' && (
          <DangerTile Icon={Trash2} disabled={busy} confirm="Tap again to delete"
            onConfirm={() => remove.mutate(id, { onSuccess: () => navigate('/seller/food', { replace: true }) })}>Delete draft</DangerTile>
        )}
      </div>
    </Card>
  );
}

/** How much of the food has sold, as a number and a bar. */
function SoldBar({ sold, total }) {
  const share = total ? Math.min(100, Math.round((sold / total) * 100)) : 0;
  return (
    <div>
      <p className="text-lg"><strong className="font-display text-2xl">{sold}</strong> of {total} portions sold</p>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-wood-100" role="progressbar" aria-valuenow={sold} aria-valuemin={0} aria-valuemax={total} aria-label="Portions sold">
        <div className="h-full rounded-full bg-gradient-to-r from-gold-400 to-clay-500 transition-[width] duration-700" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

const TILE = `tap flex min-h-22 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center
  font-display font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-60`;
const TILE_TONES = {
  plain: 'border-wood-100 bg-wood-50 text-wood-800 hover:border-wood-200 hover:bg-wood-100',
  main: 'border-gold-400 bg-gold-400 text-wood-900 hover:bg-gold-300',
};

/** One thing the seller can do with this food: a link or a button, with an icon over its name. */
function ActionTile({ Icon, to, tone = 'plain', children, ...props }) {
  const inside = (
    <>
      <Icon className="size-6" aria-hidden="true" />
      <span>{children}</span>
    </>
  );
  const className = `${TILE} ${TILE_TONES[tone]}`;
  if (to) return <Link to={to} viewTransition className={className}>{inside}</Link>;
  return <button type="button" className={className} {...props}>{inside}</button>;
}

/** An action that cannot be undone: the first tap asks, the second one does it. */
function DangerTile({ Icon, confirm, onConfirm, children, ...props }) {
  const [sure, setSure] = useState(false);
  return (
    <button type="button" onClick={() => (sure ? onConfirm() : setSure(true))} onBlur={() => setSure(false)}
      className={`${TILE} ${sure ? 'border-clay-600 bg-clay-600 text-white' : 'border-clay-50 bg-clay-50 text-clay-600 hover:border-clay-500/40'}`} {...props}>
      <Icon className="size-6" aria-hidden="true" />
      <span>{sure ? confirm : children}</span>
    </button>
  );
}
