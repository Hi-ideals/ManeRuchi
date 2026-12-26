import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { get, loginAdmin, patch, pool, post, resetDatabase } = await import('./helpers.js');
const { DELIVERY_CHARGE, code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const { makeToday, newPartner } = await import('./delivery-factories.js');

let admin;
let seller;
let customer;
before(async () => {
  await resetDatabase();
  await pool.query(`UPDATE platform_settings SET delivery_charge_paise = ${DELIVERY_CHARGE},
    reservation_minutes = 15, same_pin_area_only = TRUE, commission_bps = 1000`);
  [admin, seller, customer] = [await loginAdmin(), await newSeller(), await newCustomer()];
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

const pickupOnly = { offersDelivery: false, offersPickup: true };
const pickup = (listing, quantity = 1, extra = {}) =>
  post('/orders', {
    listingId: listing.id, quantity, fulfilment: 'PICKUP', expectedTotalPaise: listing.pricePaise * quantity, ...extra,
  }, customer.token).set('Idempotency-Key', randomUUID());

async function pay(id) {
  const { payment } = (await post(`/orders/${id}/payment`, {}, customer.token)).body.data;
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const razorpaySignature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${payment.razorpayOrderId}|${paid.id}`).digest('hex');
  return post(`/orders/${id}/payment/verify`, { razorpayPaymentId: paid.id, razorpaySignature }, customer.token);
}
const seen = async (id) => (await get(`/orders/${id}`, customer.token)).body.data.order;
const forSeller = async (id) => (await get(`/sellers/me/orders/${id}`, seller.token)).body.data.order;
const step = (id, status) => patch(`/sellers/me/orders/${id}/status`, { status }, seller.token);
const handOver = (id, value) => post(`/sellers/me/orders/${id}/handover`, { code: value }, seller.token);

test('a seller offers delivery, pickup or both, but never neither', async () => {
  const both = await publish(seller, { offersPickup: true });
  assert.deepEqual([both.offersDelivery, both.offersPickup], [true, true]);
  const plain = await publish(seller);
  assert.deepEqual([plain.offersDelivery, plain.offersPickup], [true, false]);
  const listed = (await get(`/listings/${both.id}`)).body.data.listing;
  assert.deepEqual([listed.offersDelivery, listed.offersPickup], [true, true]);

  const none = await post('/sellers/me/listings', {
    title: 'Upma', description: 'Soft rava upma', foodType: 'VEG', pricePaise: 5000, quantity: 5,
    preparationDate: listed.preparationDate, deliveryDate: listed.deliveryDate, deliveryTime: '13:00', orderDeadline: listed.orderDeadline,
    offersDelivery: false,
  }, seller.token);
  assert.equal(none.body.error.details[0].field, 'offersDelivery');
  const turnedOff = await patch(`/sellers/me/listings/${plain.id}`, { offersDelivery: false }, seller.token);
  assert.equal(turnedOff.body.error.details[0].field, 'offersDelivery');
  const changed = await patch(`/sellers/me/listings/${plain.id}`, pickupOnly, seller.token);
  assert.deepEqual([changed.body.data.listing.offersDelivery, changed.body.data.listing.offersPickup], [false, true]);
});

test('pickup costs no delivery charge, needs no address, and only where it is offered', async () => {
  const both = await publish(seller, { offersPickup: true });
  const quote = async (listing, fulfilment) =>
    post('/orders/quote', { listingId: listing.id, quantity: 2, fulfilment }, customer.token);
  assert.deepEqual((await quote(both, 'PICKUP')).body.data.quote, {
    fulfilment: 'PICKUP', unitPricePaise: 8000, quantity: 2, foodTotalPaise: 16000, deliveryChargePaise: 0, totalPaise: 16000,
  });
  assert.equal((await quote(both, 'DELIVERY')).body.data.quote.deliveryChargePaise, DELIVERY_CHARGE);

  const deliveryOnly = await publish(seller);
  const onlyPickup = await publish(seller, pickupOnly);
  assert.equal(code(await quote(deliveryOnly, 'PICKUP')), 'FULFILMENT_NOT_OFFERED');
  assert.equal(code(await quote(onlyPickup, 'DELIVERY')), 'FULFILMENT_NOT_OFFERED');
  assert.equal(code(await order(customer, onlyPickup)), 'FULFILMENT_NOT_OFFERED');
  assert.equal(code(await pickup(deliveryOnly)), 'FULFILMENT_NOT_OFFERED');

  const noAddress = await post('/orders', {
    listingId: deliveryOnly.id, quantity: 1, expectedTotalPaise: 8000 + DELIVERY_CHARGE,
  }, customer.token).set('Idempotency-Key', randomUUID());
  assert.equal(noAddress.body.error.details[0].field, 'addressId');
  assert.equal(code(await pickup(onlyPickup, 1, { expectedTotalPaise: 8000 + DELIVERY_CHARGE })), 'PRICE_CHANGED');

  const placed = await pickup(onlyPickup, 2);
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const unpaid = placed.body.data.order;
  assert.deepEqual([unpaid.fulfilment, unpaid.totalPaise, unpaid.deliveryAddress, unpaid.pickup, unpaid.deliveryCode],
    ['PICKUP', 16000, null, null, null]);
});

test('a paid pickup skips delivery partners, and the code completes it at the kitchen', async () => {
  const partner = await newPartner(admin, { pincode: '560041' });
  const listing = await publish(seller, pickupOnly);
  const { id } = (await pickup(listing, 2)).body.data.order;
  assert.equal((await pay(id)).body.data.order.status, 'PAID');

  const { rowCount } = await pool.query('SELECT 1 FROM deliveries WHERE order_id = $1', [id]);
  assert.equal(rowCount, 0);
  assert.equal((await get('/delivery/requests', partner.token)).body.data.requests.length, 0);

  const paid = await seen(id);
  assert.match(paid.deliveryCode, /^\d{4}$/);
  assert.deepEqual(paid.pickup, {
    address: '12, 3rd Cross, Jayanagar', city: 'Bengaluru', pincode: '560041', phone: seller.input.phone,
  });
  assert.equal((await forSeller(id)).customer.phone, customer.input.phone);
  assert.equal((await forSeller(id)).fulfilment, 'PICKUP');

  assert.equal(code(await handOver(id, paid.deliveryCode)), 'NOT_READY');
  await step(id, 'PREPARING');
  await step(id, 'READY');
  assert.equal(code(await handOver(id, paid.deliveryCode)), 'TOO_EARLY');
  await makeToday(id);
  const wrong = paid.deliveryCode === '0000' ? '1111' : '0000';
  assert.equal(code(await handOver(id, wrong)), 'WRONG_PICKUP_CODE');
  const done = await handOver(id, paid.deliveryCode);
  assert.equal(done.body.data.order.status, 'DELIVERED');
  assert.equal(code(await handOver(id, paid.deliveryCode)), 'NOT_READY');

  const after = await seen(id);
  assert.deepEqual([after.deliveryCode, after.pickup.phone], [null, null]);
  assert.deepEqual(after.timeline.map((entry) => entry.status), ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'DELIVERED']);
  const { rows } = await pool.query('SELECT kind, net_paise FROM earnings WHERE order_id = $1', [id]);
  assert.deepEqual(rows, [{ kind: 'SELLER', net_paise: 14400 }]);
  const types = (await get('/notifications?pageSize=100', customer.token)).body.data.notifications
    .filter((item) => item.orderId === id).map((item) => item.title);
  assert.ok(types.includes('Ready to pick up'));
});

test('wrong codes lock the pickup, and only the admin can then complete it', async () => {
  const listing = await publish(seller, pickupOnly);
  const { id } = (await pickup(listing)).body.data.order;
  await pay(id);
  await step(id, 'PREPARING');
  await step(id, 'READY');
  await makeToday(id);
  const right = (await seen(id)).deliveryCode;
  const wrong = right === '0000' ? '1111' : '0000';
  for (let tries = 0; tries < 5; tries += 1) assert.equal(code(await handOver(id, wrong)), 'WRONG_PICKUP_CODE');
  assert.equal(code(await handOver(id, right)), 'PICKUP_CODE_LOCKED');

  const done = await post(`/admin/orders/${id}/complete`, { reason: 'Customer showed the payment on the phone.' }, admin.token);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.deepEqual([done.body.data.order.status, done.body.data.order.fulfilment, done.body.data.order.wrongPickupCodes],
    ['DELIVERED', 'PICKUP', 5]);
  assert.match(done.body.data.order.completedNote, /payment on the phone/);
});

test('a delivery cannot be handed over at the kitchen, and a pickup never goes on the road', async () => {
  const listing = await publish(seller, { offersPickup: true });
  const delivered = (await order(customer, listing)).body.data.order.id;
  await pay(delivered);
  await step(delivered, 'PREPARING');
  await step(delivered, 'READY');
  assert.equal(code(await handOver(delivered, '1234')), 'NOT_A_PICKUP');

  const picked = (await pickup(listing)).body.data.order.id;
  await pay(picked);
  const { rows } = await pool.query("UPDATE orders SET status = 'READY' WHERE id = $1 RETURNING *", [picked]);
  const { changeStatus } = await import('../src/modules/orders/order-status.js');
  await assert.rejects(changeStatus(pool, rows[0], 'OUT_FOR_DELIVERY'), { code: 'INVALID_STATUS_CHANGE' });
  const { rows: road } = await pool.query('SELECT * FROM orders WHERE id = $1', [delivered]);
  await assert.rejects(changeStatus(pool, road[0], 'DELIVERED'), { code: 'INVALID_STATUS_CHANGE' });
});
