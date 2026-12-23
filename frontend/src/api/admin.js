import { queryOptions } from '@tanstack/react-query';
import { api, withQuery } from './client.js';
import { pagedQuery } from './paged.js';

const admin = (key, path, pick = (data) => data, options) =>
  queryOptions({ queryKey: ['mine', 'admin', ...key], queryFn: async () => pick(await api(`/admin${path}`)), ...options });
const send = (method) => (path, body) => api(`/admin${path}`, { method, body });
const [post, patch, put] = ['POST', 'PATCH', 'PUT'].map(send);
const part = encodeURIComponent;

/** Any admin list: orders, users, delivery-partners, listings, payments, refunds, payouts, complaints. */
export const listQuery = (name, params) => pagedQuery(['mine', 'admin', name], `/admin/${name}`, params);

export const dashboardQuery = () => admin(['dashboard'], '/dashboard', undefined, { refetchInterval: 60_000 });
export const reportQuery = (range) => admin(['report', range], withQuery('/reports', range));
export const settingsQuery = () => admin(['settings'], '/settings', (data) => data.settings);
export const saveSettings = (body) => put('/settings', body);

export const orderQuery = (id) => admin(['order', id], `/orders/${part(id)}`, (data) => data.order);
export const actOnOrder = (id, action, body) => post(`/orders/${id}/${action}`, body);

export const userQuery = (id) => admin(['user', id], `/users/${part(id)}`, (data) => data.user);
export const setUserStatus = (id, status) => patch(`/users/${id}/status`, { status });
export const reviewPartner = (id, body) => patch(`/delivery-partners/${id}/review`, body);

export const removeFood = (id, reason) => post(`/listings/${id}/remove`, { reason });
export const restoreFood = (id) => post(`/listings/${id}/restore`);

export const retryRefund = (id) => post(`/refunds/${id}/retry`);
export const recordPayout = (body) => post('/payouts', body);

export const complaintQuery = (id) => admin(['complaint', id], `/complaints/${part(id)}`, (data) => data.complaint);
export const answerComplaint = (id, message, isSolved) =>
  post(`/complaints/${id}/${isSolved ? 'resolve' : 'messages'}`, { message });
