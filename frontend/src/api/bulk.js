import { queryOptions } from '@tanstack/react-query';
import { api } from './client.js';

/** Bulk order requests: a customer asks a kitchen for many plates, and the kitchen answers. */
export const myBulkRequestsQuery = () =>
  queryOptions({ queryKey: ['mine', 'bulk'], queryFn: async () => (await api('/bulk-requests')).requests });
/** One request, with `offer`: the private food to pay for once the kitchen said yes. */
export const bulkRequestQuery = (id) =>
  queryOptions({ queryKey: ['mine', 'bulk', id], queryFn: () => api(`/bulk-requests/${encodeURIComponent(id)}`) });
export const askForBulk = (body) => api('/bulk-requests', { method: 'POST', body });
export const cancelBulk = (id) => api(`/bulk-requests/${id}/cancel`, { method: 'POST' });

export const sellerBulkRequestsQuery = () =>
  queryOptions({ queryKey: ['mine', 'seller', 'bulk'], queryFn: async () => (await api('/sellers/me/bulk-requests')).requests });
export const acceptBulk = (id, body) => api(`/sellers/me/bulk-requests/${id}/accept`, { method: 'POST', body });
export const declineBulk = (id, reason) => api(`/sellers/me/bulk-requests/${id}/decline`, { method: 'POST', body: { reason } });

export const BULK_STATUS = {
  PENDING: ['open', '⏳ Waiting for the kitchen'],
  ACCEPTED: ['done', '✅ Kitchen said yes'],
  ORDERED: ['done', '🎉 Ordered'],
  DECLINED: ['closed', 'Kitchen said no'],
  CANCELLED: ['closed', 'Cancelled'],
  EXPIRED: ['closed', 'Expired'],
};

/** "tomorrow", or "on Fri, 25 Dec". */
export const onDay = (dayText) => (/^(today|tomorrow)$/.test(dayText) ? dayText : `on ${dayText}`);
/** An offer stays open until the delivery day starts; that reads better as the last minute before. */
export const lastMinuteBefore = (moment) => new Date(new Date(moment).getTime() - 60_000);
