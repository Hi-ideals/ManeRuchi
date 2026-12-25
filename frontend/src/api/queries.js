import { queryOptions } from '@tanstack/react-query';
import { api, withQuery } from './client.js';
import { pagedQuery } from './paged.js';

export const listingsQuery = (params) =>
  queryOptions({
    queryKey: ['listings', params],
    queryFn: () => api(withQuery('/listings', params)),
  });

/** Categories and the banner photo. */
export const homeQuery = () =>
  queryOptions({ queryKey: ['home', 'public'], queryFn: () => api('/home'), staleTime: 5 * 60_000 });
export const adminHomeQuery = () =>
  queryOptions({ queryKey: ['home', 'admin'], queryFn: () => api('/admin/home') });

export const browseQuery = (params) => pagedQuery(['browse'], '/listings', params, 12);

export const listingQuery = (id) =>
  queryOptions({
    queryKey: ['listing', id],
    queryFn: async () => (await api(`/listings/${encodeURIComponent(id)}`)).listing,
  });

/** A kitchen's recent sold-out food, which customers can ask for again. */
/** Kitchens for customers to look through. */
export const kitchensQuery = (params) => pagedQuery(['listings', 'kitchens'], '/sellers', params);

/** Recently sold-out food from every kitchen. */
export const soldOutQuery = ({ deliverTo }) =>
  queryOptions({
    queryKey: ['listings', 'sold-out', deliverTo ?? null],
    queryFn: async () => (await api(withQuery('/listings/sold-out', { deliverTo }))).listings,
  });

export const pastFoodQuery = (sellerId) =>
  queryOptions({
    queryKey: ['listings', 'past', sellerId],
    queryFn: async () => (await api(`/sellers/${encodeURIComponent(sellerId)}/past-food`)).listings,
  });

export const sellerQuery = (id) =>
  queryOptions({
    queryKey: ['seller', id],
    queryFn: async () => (await api(`/sellers/${encodeURIComponent(id)}`)).seller,
  });

/** Customers' stars and words, for a dish (by any of its listings) or a whole kitchen. */
export const dishReviewsQuery = (listingId) =>
  pagedQuery(['listings', 'reviews', 'dish', listingId], `/listings/${encodeURIComponent(listingId)}/reviews`, {}, 10);
export const kitchenReviewsQuery = (sellerId) =>
  pagedQuery(['listings', 'reviews', 'kitchen', sellerId], `/sellers/${encodeURIComponent(sellerId)}/reviews`, {}, 10);
