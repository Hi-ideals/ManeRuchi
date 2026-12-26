import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { approveSeller, pool, post, put, registerUser } from './helpers.js';
import { indiaDate } from '../src/utils/dates.js';

const DAY = 86_400_000;
export const DELIVERY_CHARGE = 3000;

export const addressInput = (extra = {}) => ({
  recipientName: 'Ravi Kumar', phone: '9876500000', line1: '45, 5th Main, Malleshwaram',
  city: 'Bengaluru', pincode: '560003', ...extra,
});

export async function newSeller() {
  const seller = await registerUser();
  await approveSeller(seller.id);
  const res = await put('/sellers/me', {
    kitchenName: 'Asha Kitchen', pickupAddress: '12, 3rd Cross, Jayanagar', city: 'Bengaluru', pincode: '560041',
  }, seller.token);
  assert.equal(res.status, 200);
  return seller;
}

export async function newCustomer(extra) {
  const customer = await registerUser();
  const res = await post('/addresses', addressInput(extra), customer.token);
  assert.equal(res.status, 201);
  return { ...customer, addressId: res.body.data.address.id };
}

/** Publishes directly, because photos are covered by the listing tests. */
export async function publish(seller, extra = {}) {
  const date = indiaDate(new Date(Date.now() + 2 * DAY));
  const res = await post('/sellers/me/listings', {
    title: 'Masala Dosa', description: 'Crisp dosa with potato', foodType: 'VEG', pricePaise: 8000,
    quantity: 10, preparationDate: date, deliveryDate: date, deliveryTime: '13:00',
    orderDeadline: new Date(Date.now() + DAY).toISOString(), ...extra,
  }, seller.token);
  assert.equal(res.status, 201);
  await pool.query("UPDATE listings SET status = 'PUBLISHED' WHERE id = $1", [res.body.data.listing.id]);
  return res.body.data.listing;
}

export const order = (customer, listing, quantity = 1, { key = randomUUID(), ...extra } = {}) =>
  post('/orders', {
    listingId: listing.id, quantity, addressId: customer.addressId,
    expectedTotalPaise: listing.pricePaise * quantity + DELIVERY_CHARGE, ...extra,
  }, customer.token).set('Idempotency-Key', key);

export const stock = async (listing) =>
  (await pool.query('SELECT quantity_available AS n FROM listings WHERE id = $1', [listing.id])).rows[0].n;

export const code = (res) => res.body.error?.code;
