import { queryOptions } from '@tanstack/react-query';
import { api } from './client.js';
import { pagedQuery } from './paged.js';

const mine = (key, path, pick, options) =>
  queryOptions({ queryKey: ['mine', 'delivery', ...key], queryFn: async () => pick(await api(path)), ...options });
const act = (id, action, body) => api(`/delivery/orders/${id}/${action}`, { method: 'POST', body });

export const requestsQuery = () =>
  // Live messages bring new requests at once. This covers a missed one.
  mine(['requests'], '/delivery/requests', (data) => data.requests, { refetchInterval: 30_000 });
export const deliveriesQuery = (view) => pagedQuery(['mine', 'delivery', 'list'], '/delivery/orders', { view });
export const deliveryQuery = (id) =>
  mine(['order', id], `/delivery/orders/${encodeURIComponent(id)}`, (data) => data.delivery, { refetchInterval: 60_000 });

export const setOnline = (isOnline) => api('/delivery/availability', { method: 'PATCH', body: { isOnline } });
export const setArea = (pincode) => api('/delivery/area', { method: 'PATCH', body: { pincode } });
export const acceptRequest = (id) => act(id, 'accept');
export const pickUp = (id) => act(id, 'pickup');
export const deliver = (id, code) => act(id, 'deliver', { code });
