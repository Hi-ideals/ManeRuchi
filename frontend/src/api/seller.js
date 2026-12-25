import { queryOptions } from '@tanstack/react-query';
import { api, withQuery } from './client.js';
import { pagedQuery } from './paged.js';

const ME = '/sellers/me';
const mine = (key, path, pick = (data) => data) =>
  queryOptions({ queryKey: ['mine', 'seller', ...key], queryFn: async () => pick(await api(path)) });
const part = encodeURIComponent;
const onListing = async (path, options) => (await api(`${ME}/listings${path}`, options)).listing;

/** `{ profile, commissionBps, approvalStatus }`. The profile is null until the kitchen is set up. */
export const kitchenQuery = () => mine(['kitchen'], ME);
export const saveKitchen = (body) => api(ME, { method: 'PUT', body });

/** The seller approval form: details, two photos, and whether it was sent and answered. */
export const sellerApplicationQuery = () => mine(['application'], `${ME}/application`, (data) => data.application);
export const saveSellerApplication = (details) => api(`${ME}/application`, { method: 'PUT', body: details });
export function uploadSellerDocument(kind, file) {
  const body = new FormData();
  body.append('image', file);
  return api(`${ME}/application/documents/${kind}`, { method: 'PUT', body });
}
export const submitSellerApplication = () => api(`${ME}/application/submit`, { method: 'POST' });
/** The seller's food that customers asked for again, most wanted first. */
export const requestsQuery = () => mine(['requests'], `${ME}/requests`, (data) => data.listings);
export const overviewQuery = () => mine(['overview'], `${ME}/overview`);

export const sellerOrdersQuery = (params) => pagedQuery(['mine', 'seller', 'orders'], `${ME}/orders`, params);
export const sellerOrderQuery = (id) => mine(['order', id], `${ME}/orders/${part(id)}`, (data) => data.order);
export const handOver = (id, code) => api(`${ME}/orders/${id}/handover`, { method: 'POST', body: { code } });
export const setOrderStatus = (id, status) =>
  api(`${ME}/orders/${id}/status`, { method: 'PATCH', body: { status } });

/** Moves every order of one food from one step to the next. Returns how many moved. */
export async function setAllOrders({ listingId, from, to }) {
  let moved = 0;
  for (;;) {
    // Each moved order leaves this list, so the first page is always the next batch.
    const { orders } = await api(withQuery(`${ME}/orders`, { status: from, listingId, pageSize: 100 }));
    if (!orders.length) return moved;
    for (const { id } of orders) {
      await setOrderStatus(id, to);
      moved += 1;
    }
  }
}

export const ownListingsQuery = (params) => pagedQuery(['mine', 'seller', 'listings'], `${ME}/listings`, params);
export const ownListingQuery = (id) => mine(['listing', id], `${ME}/listings/${part(id)}`, (data) => data.listing);
export const saveListing = (id, body) => onListing(id ? `/${id}` : '', { method: id ? 'PATCH' : 'POST', body });
export const publishListing = (id) => onListing(`/${id}/publish`, { method: 'POST' });
export const closeListing = (id) => onListing(`/${id}/close`, { method: 'POST' });
export const deleteListing = (id) => api(`${ME}/listings/${id}`, { method: 'DELETE' });

const MAX_PHOTOS = 5;
/**
 * Makes the saved photos match `photos`, in order. Each is `{ id }` when already saved or
 * `{ file }` when new. `onSaved(photo, id)` lets a form remember what is done, so that
 * trying again after a failure does not upload a photo twice.
 */
export async function savePhotos(listing, photos, onSaved) {
  const keep = new Set(photos.map((photo) => photo.id).filter(Boolean));
  const unwanted = listing.images.filter((image) => !keep.has(image.id)).map((image) => image.id);
  const remove = (id) => onListing(`/${listing.id}/images/${id}`, { method: 'DELETE' });
  let saved = listing;
  const ids = [];
  for (const photo of photos) {
    if (photo.id) {
      ids.push(photo.id);
      continue;
    }
    // Uploads go first, because food on sale must always keep one photo.
    if (saved.images.length >= MAX_PHOTOS) saved = await remove(unwanted.pop());
    const body = new FormData();
    body.append('image', photo.file);
    saved = await onListing(`/${listing.id}/images`, { method: 'POST', body });
    const { id } = saved.images.at(-1);
    ids.push(id);
    onSaved(photo, id);
  }
  for (const id of unwanted) saved = await remove(id);
  if (ids.length && ids.join() !== saved.images.map((image) => image.id).join()) {
    saved = await onListing(`/${listing.id}/images/order`, { method: 'PUT', body: { imageIds: ids } });
  }
  return saved;
}

export const earningsQuery = () => pagedQuery(['mine', 'seller', 'earnings'], '/payouts/earnings');
export const payoutsQuery = () => pagedQuery(['mine', 'seller', 'payouts'], '/payouts');
export const accountQuery = () => mine(['account'], '/payouts/account', (data) => data.account);
export const saveAccount = (body) => api('/payouts/account', { method: 'PUT', body });
