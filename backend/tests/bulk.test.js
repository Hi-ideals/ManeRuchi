import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { get, pool, post, registerUser, resetDatabase } = await import('./helpers.js');
const { code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const { indiaDate } = await import('../src/utils/dates.js');

const day = (days) => indiaDate(new Date(Date.now() + days * 86_400_000));
let seller;
let food;
before(async () => {
  await resetDatabase();
  seller = await newSeller();
  food = await publish(seller, { title: 'Veg Pulao', quantity: 2 });
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

const ask = (customer, extra = {}) => post('/bulk-requests', {
  sellerId: seller.id, listingId: food.id, title: 'Veg Pulao', quantity: 20, deliveryDate: day(3),
  fulfilment: 'DELIVERY', note: 'Birthday party, less spicy please', ...extra,
}, customer.token);
const accept = (id, unitPricePaise = 6000, token = seller.token) =>
  post(`/sellers/me/bulk-requests/${id}/accept`, { unitPricePaise, message: 'Happy to cook for you' }, token);

async function pay(customer, orderId) {
  const { payment } = (await post(`/orders/${orderId}/payment`, {}, customer.token)).body.data;
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const razorpaySignature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${payment.razorpayOrderId}|${paid.id}`).digest('hex');
  return post(`/orders/${orderId}/payment/verify`, { razorpayPaymentId: paid.id, razorpaySignature }, customer.token);
}

test('a bulk request needs enough plates, a later day and another kitchen', async () => {
  const customer = await newCustomer();
  const field = async (extra) => (await ask(customer, extra)).body.error?.details?.[0]?.field;
  assert.equal(await field({ quantity: 3 }), 'quantity');
  assert.equal(await field({ deliveryDate: day(0) }), 'deliveryDate', 'not for today');
  assert.equal(await field({ deliveryDate: day(40) }), 'deliveryDate', 'not too far ahead');
  assert.equal(code(await ask(seller)), 'OWN_KITCHEN');
  const stranger = await newSeller();
  const otherFood = await publish(stranger);
  assert.equal(code(await ask(customer, { listingId: otherFood.id })), 'NOT_FOUND');
  for (let i = 0; i < 3; i += 1) assert.equal((await ask(customer)).status, 201);
  assert.equal(code(await ask(customer)), 'TOO_MANY_REQUESTS_OPEN');
});

test('the kitchen is told, says yes with a price, and only the customer who asked can order it', async () => {
  const [customer, other] = [await newCustomer(), await newCustomer()];
  const { request } = (await ask(customer)).body.data;
  assert.equal(request.status, 'PENDING');
  const told = (await get('/notifications', seller.token)).body.data.notifications;
  assert.ok(told.some((item) => item.type === 'BULK_REQUESTED'));
  const seen = (await get('/sellers/me/bulk-requests', seller.token)).body.data.requests.find((r) => r.id === request.id);
  assert.equal(seen.note, 'Birthday party, less spicy please');
  assert.equal(seen.customerName.split(' ').length, 1, 'only the first name before payment');

  assert.equal((await accept(request.id, 6000, customer.token)).status, 403, 'customers cannot answer');
  const accepted = (await accept(request.id)).body.data.request;
  assert.deepEqual([accepted.status, accepted.unitPricePaise, accepted.foodTotalPaise], ['ACCEPTED', 6000, 120000]);
  assert.equal(code(await accept(request.id)), 'REQUEST_CLOSED', 'answered once');
  const news = (await get('/notifications', customer.token)).body.data.notifications;
  assert.ok(news.some((item) => item.type === 'BULK_ACCEPTED'));

  const { offer } = (await get(`/bulk-requests/${request.id}`, customer.token)).body.data;
  assert.deepEqual([offer.pricePaise, offer.quantityAvailable, offer.deliveryDate], [6000, 20, day(3)]);
  // Private: not on the menu, not on the food page, and not orderable by anyone else.
  assert.equal((await get(`/listings/${offer.id}`)).status, 404);
  assert.ok(!(await get('/listings?pageSize=100')).body.data.listings.some((item) => item.id === offer.id));
  assert.ok(!(await get('/sellers/me/listings', seller.token)).body.data.listings.some((item) => item.id === offer.id));
  assert.equal((await get(`/bulk-requests/${request.id}`, other.token)).status, 404);
  assert.equal(code(await order(other, offer, 20)), 'NOT_FOUND');

  const placed = await order(customer, offer, 20);
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  assert.equal(placed.body.data.order.totalPaise, 120000 + 3000);
  assert.equal((await pay(customer, placed.body.data.order.id)).body.data.order.status, 'PAID');
  assert.equal((await get(`/bulk-requests/${request.id}`, customer.token)).body.data.request.status, 'ORDERED');
  const sellerOrders = (await get('/sellers/me/orders', seller.token)).body.data.orders;
  assert.ok(sellerOrders.some((item) => item.id === placed.body.data.order.id), 'the kitchen gets a normal paid order');
});

test('a kitchen can say no, and the customer can cancel before paying', async () => {
  const customer = await newCustomer();
  const first = (await ask(customer)).body.data.request;
  const declined = await post(`/sellers/me/bulk-requests/${first.id}/decline`, { reason: 'We are closed that day.' }, seller.token);
  assert.equal(declined.body.data.request.status, 'DECLINED');
  assert.ok((await get('/notifications', customer.token)).body.data.notifications.some((item) => item.type === 'BULK_DECLINED'));

  const second = (await ask(customer)).body.data.request;
  await accept(second.id);
  const { offer } = (await get(`/bulk-requests/${second.id}`, customer.token)).body.data;
  assert.equal((await post(`/bulk-requests/${second.id}/cancel`, {}, customer.token)).body.data.request.status, 'CANCELLED');
  assert.equal(code(await order(customer, offer, 20)), 'NOT_FOUND', 'a cancelled offer cannot be ordered');
  assert.equal(code(await post(`/bulk-requests/${second.id}/cancel`, {}, customer.token)), 'REQUEST_CLOSED');
});

test('a question not answered by its day expires, and sellers must be approved to answer', async () => {
  const customer = await newCustomer();
  const { request } = (await ask(customer)).body.data;
  await pool.query("UPDATE bulk_requests SET delivery_date = delivery_date - 5 WHERE id = $1", [request.id]);
  assert.equal((await get(`/bulk-requests/${request.id}`, customer.token)).body.data.request.status, 'EXPIRED');
  assert.equal(code(await accept(request.id)), 'REQUEST_CLOSED');
  const notSeller = await registerUser();
  assert.equal(code(await get('/sellers/me/bulk-requests', notSeller.token)), 'SELLER_NOT_APPROVED');
});
