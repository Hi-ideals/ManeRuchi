import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { showToast } from '../components/toast.jsx';
import { api } from './client.js';
import { pagedQuery } from './paged.js';

/** Everything private starts with 'mine', so that logging out removes it all at once. */
const mine = (key, path, pick, options) =>
  queryOptions({ queryKey: ['mine', ...key], queryFn: async () => pick(await api(path)), ...options });

const post = (path, body) => api(path, { method: 'POST', body });
const part = encodeURIComponent;

export const meQuery = () => mine(['me'], '/auth/me', (data) => data.user);
export const partnerQuery = () => mine(['partner'], '/delivery/me', (data) => data.partner);

export const addressesQuery = () => mine(['addresses'], '/addresses', (data) => data.addresses);
export async function saveAddress(id, body) {
  const { address } = await api(id ? `/addresses/${id}` : '/addresses', { method: id ? 'PUT' : 'POST', body });
  return address;
}
export const deleteAddress = (id) => api(`/addresses/${id}`, { method: 'DELETE' });

/** Sold-out food this customer asked for again. */
export const wantedQuery = () => mine(['wanted'], '/listings/requested', (data) => data.listingIds);
export const askAgain = (id) => api(`/listings/${id}/request`, { method: 'PUT' });
export const takeBackAsk = (id) => api(`/listings/${id}/request`, { method: 'DELETE' });

export const ordersQuery = () => pagedQuery(['mine', 'orders'], '/orders');
export const orderQuery = (id) =>
  mine(['order', id], `/orders/${part(id)}`, (data) => data.order, {
    // Live messages bring most changes. This covers a missed one and a payment being confirmed.
    refetchInterval: ({ state }) => {
      const status = state.data?.status;
      if (status === 'PENDING_PAYMENT') return 8000;
      return ['DELIVERED', 'CANCELLED', 'EXPIRED'].includes(status) ? false : 60_000;
    },
  });
export const quoteQuery = (body) =>
  queryOptions({
    queryKey: ['mine', 'quote', body],
    queryFn: async () => (await post('/orders/quote', body)).quote,
    retry: false,
    staleTime: 0,
  });
export const placeOrder = async (key, body) =>
  (await api('/orders', { method: 'POST', body, headers: { 'Idempotency-Key': key } })).order;
export const cancelOrder = (id) => post(`/orders/${id}/cancel`);
/** Stars and a few words for food the customer has received. */
export const saveReview = async (orderId, body) => (await api(`/orders/${part(orderId)}/review`, { method: 'PUT', body })).review;
export const deleteReview = (orderId) => api(`/orders/${part(orderId)}/review`, { method: 'DELETE' });

export const notificationsQuery = () => pagedQuery(['mine', 'notifications'], '/notifications');
export const unreadQuery = () =>
  mine(['unread'], '/notifications?unreadOnly=true&pageSize=1', (data) => data.unreadCount);
export const markRead = (id) => post(`/notifications/${id}/read`);
export const markAllRead = () => post('/notifications/read-all');

export const complaintsQuery = () => pagedQuery(['mine', 'complaints'], '/complaints');
export const complaintQuery = (id) => mine(['complaint', id], `/complaints/${part(id)}`, (data) => data.complaint);
export const raiseComplaint = async (body) => (await post('/complaints', body)).complaint;
export const replyToComplaint = (id, message) => post(`/complaints/${id}/messages`, { message });

/** Reloads private data that is on screen, and public food, whose stock may have changed. */
export function useRefreshMine() {
  const queryClient = useQueryClient();
  return () => Promise.all(
    ['mine', 'listing', 'listings', 'browse'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  );
}

/** For a change made with one tap: refreshes the page and shows how it went. */
export function useChange(change, message) {
  const refresh = useRefreshMine();
  return useMutation({
    mutationFn: change,
    onSuccess: () => { if (message) showToast(message); },
    onError: (error) => showToast(error.message),
    onSettled: refresh,
  });
}
