import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { get, patch, pool, post, registerPartner } from './helpers.js';
import { order } from './factories.js';
import { indiaDate } from '../src/utils/dates.js';

export async function newPartner(admin, { online = true, pincode = '560001' } = {}) {
  const partner = await registerPartner({ pincode });
  await patch(`/admin/delivery-partners/${partner.id}/review`, { decision: 'APPROVED' }, admin.token);
  if (online) await patch('/delivery/availability', { isOnline: true }, partner.token);
  return partner;
}

/** Orders and pays through the real endpoints and the fake Razorpay. Returns the order id. */
export async function paidOrder(razorpay, customer, listing, quantity = 1) {
  const { id } = (await order(customer, listing, quantity)).body.data.order;
  const { payment } = (await post(`/orders/${id}/payment`, {}, customer.token)).body.data;
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const razorpaySignature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${payment.razorpayOrderId}|${paid.id}`).digest('hex');
  const res = await post(
    `/orders/${id}/payment/verify`, { razorpayPaymentId: paid.id, razorpaySignature }, customer.token);
  assert.equal(res.body.data.order.status, 'PAID');
  return id;
}

export async function cook(seller, id) {
  for (const status of ['PREPARING', 'READY']) {
    assert.equal((await patch(`/sellers/me/orders/${id}/status`, { status }, seller.token)).status, 200);
  }
}

export const makeToday = (id) =>
  pool.query('UPDATE orders SET preparation_date = $2, delivery_date = $2 WHERE id = $1', [id, indiaDate()]);

export const codeFor = async (customer, id) =>
  (await get(`/orders/${id}`, customer.token)).body.data.order.deliveryCode;

export const act = (partner, id, action, body = {}) =>
  post(`/delivery/orders/${id}/${action}`, body, partner.token);

/** Takes a paid order to OUT_FOR_DELIVERY with this partner. */
export async function onTheRoad(seller, partner, id) {
  assert.equal((await act(partner, id, 'accept')).status, 200);
  await cook(seller, id);
  await makeToday(id);
  assert.equal((await act(partner, id, 'pickup')).status, 200);
}

export async function deliver(seller, customer, partner, id) {
  await onTheRoad(seller, partner, id);
  const res = await act(partner, id, 'deliver', { code: await codeFor(customer, id) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
}
