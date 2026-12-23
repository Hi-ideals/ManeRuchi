import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  del, get, patch, pool, post, put, registerPartner, registerUser, resetDatabase,
} from './helpers.js';
import {
  addressInput, code, newCustomer, newSeller, order, publish as publishFor, stock,
} from './factories.js';
import { expireUnpaidOrders } from '../src/modules/orders/orders.service.js';
import { indiaDate } from '../src/utils/dates.js';

const publish = (extra) => publishFor(seller, extra);
const pay = (id) =>
  pool.query("UPDATE orders SET status = 'PAID', paid_at = now() WHERE id = $1", [id]);

let seller;
let customer;
before(async () => {
  await resetDatabase();
  seller = await newSeller();
  customer = await newCustomer();
});
after(() => pool.end());

test('addresses keep exactly one default and stay private', async () => {
  const user = await newCustomer();
  const second = await post('/addresses', addressInput({ label: 'Work', isDefault: true }), user.token);
  const list = async () => (await get('/addresses', user.token)).body.data.addresses;
  assert.deepEqual((await list()).map((a) => [a.label, a.isDefault]), [['Work', true], ['Home', false]]);

  const path = `/addresses/${second.body.data.address.id}`;
  const kept = await put(path, addressInput({ label: 'Office', isDefault: false }), user.token);
  assert.equal(kept.body.data.address.isDefault, true);
  assert.equal((await put(path, addressInput(), customer.token)).status, 404);
  assert.equal((await del(path, customer.token)).status, 404);
  assert.equal((await del(path, user.token)).status, 204);
  assert.deepEqual((await list()).map((a) => [a.label, a.isDefault]), [['Home', true]]);
  assert.equal((await post('/addresses', addressInput({ phone: '1' }), user.token)).status, 400);

  await Promise.all(Array.from({ length: 5 }, () =>
    post('/addresses', addressInput({ isDefault: true }), user.token)));
  assert.equal((await list()).filter((a) => a.isDefault).length, 1);
});

test('the backend calculates the price', async () => {
  const listing = await publish();
  const quote = await post('/orders/quote', { listingId: listing.id, quantity: 2 }, customer.token);
  assert.deepEqual(quote.body.data.quote, {
    fulfilment: 'DELIVERY', unitPricePaise: 8000, quantity: 2, foodTotalPaise: 16000, deliveryChargePaise: 3000,
    totalPaise: 19000,
  });

  const cheat = await order(customer, listing, 2, { expectedTotalPaise: 100 });
  assert.equal(code(cheat), 'PRICE_CHANGED');
  assert.equal(cheat.body.error.details.totalPaise, 19000);
  assert.equal(await stock(listing), 10);
});

test('placing an order reserves stock and keeps its own copy of the details', async () => {
  const listing = await publish();
  const res = await order(customer, listing, 3);
  assert.equal(res.status, 201);
  const placed = res.body.data.order;
  assert.match(placed.orderNumber, /^MR\d{6}$/);
  assert.equal(placed.status, 'PENDING_PAYMENT');
  assert.equal(placed.totalPaise, 27000);
  const minutes = (new Date(placed.payBefore) - Date.now()) / 60_000;
  assert.ok(minutes > 14 && minutes <= 15.1);
  assert.equal(await stock(listing), 7);

  await patch(`/sellers/me/listings/${listing.id}`, { title: 'Renamed', pricePaise: 9900 }, seller.token);
  await put(`/addresses/${customer.addressId}`, addressInput({ line1: 'Somewhere else' }), customer.token);
  const later = (await get(`/orders/${placed.id}`, customer.token)).body.data.order;
  assert.equal(later.food.title, 'Masala Dosa');
  assert.equal(later.totalPaise, 27000);
  assert.equal(later.deliveryAddress.line1, '45, 5th Main, Malleshwaram');
  assert.deepEqual(later.timeline.map((entry) => entry.status), ['PENDING_PAYMENT']);
});

test('a repeated checkout creates one order, even when sent at the same time', async () => {
  const listing = await publish({ quantity: 1 });
  const key = randomUUID();
  const results = await Promise.all(Array.from({ length: 5 }, () => order(customer, listing, 1, { key })));
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 200, 200, 200, 201]);
  assert.equal(new Set(results.map((res) => res.body.data.order.id)).size, 1);
  assert.equal(await stock(listing), 0);

  const other = await publish();
  assert.equal(code(await order(customer, other, 1, { key })), 'IDEMPOTENCY_KEY_REUSED');
  assert.equal((await order(customer, other, 1, { key: 'abc' })).status, 400);
});

test('simultaneous customers cannot oversell', async () => {
  const listing = await publish({ quantity: 5 });
  const customers = await Promise.all(Array.from({ length: 12 }, () => newCustomer()));
  const results = await Promise.all(customers.map((buyer) => order(buyer, listing)));
  assert.equal(results.filter((res) => res.status === 201).length, 5);
  assert.equal(results.filter((res) => code(res) === 'NOT_ENOUGH_STOCK').length, 7);
  assert.equal(await stock(listing), 0);
});

test('orders are refused with a clear reason', async () => {
  const buyer = await newCustomer();
  const listing = await publish();
  const set = (sql) => pool.query(`UPDATE listings SET ${sql} WHERE id = $1`, [listing.id]);

  assert.equal(code(await order(buyer, listing, 11)), 'NOT_ENOUGH_STOCK');
  const own = await post('/addresses', addressInput(), seller.token);
  assert.equal(code(await order({ ...seller, addressId: own.body.data.address.id }, listing)), 'OWN_LISTING');
  assert.equal((await order({ ...buyer, addressId: customer.addressId }, listing)).status, 404);
  assert.equal(code(await order(await newCustomer({ pincode: '570001' }), listing)), 'OUTSIDE_DELIVERY_AREA');

  await set('order_deadline = now()');
  assert.equal(code(await order(buyer, listing)), 'ORDERS_CLOSED');
  await set("order_deadline = now() + interval '1 day', status = 'CLOSED'");
  assert.equal((await order(buyer, listing)).status, 404);

  const partner = await registerPartner();
  assert.equal((await get('/orders', partner.token)).status, 403);
  assert.equal((await get('/orders')).status, 401);
});

test('a customer can hold at most five unpaid orders', async () => {
  const buyer = await newCustomer();
  const listing = await publish();
  for (let i = 0; i < 5; i += 1) assert.equal((await order(buyer, listing)).status, 201);
  assert.equal(code(await order(buyer, listing)), 'TOO_MANY_UNPAID_ORDERS');
  assert.equal(await stock(listing), 5);
});

test('cancelling an unpaid order returns stock exactly once', async () => {
  const buyer = await newCustomer();
  const listing = await publish();
  const { id } = (await order(buyer, listing, 4)).body.data.order;
  const cancel = (token) => post(`/orders/${id}/cancel`, {}, token);

  assert.equal((await cancel(customer.token)).status, 404);
  const results = await Promise.all([cancel(buyer.token), cancel(buyer.token), cancel(buyer.token)]);
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 409, 409]);
  assert.equal(await stock(listing), 10);

  const paid = (await order(buyer, listing)).body.data.order;
  await pay(paid.id);
  assert.equal(code(await post(`/orders/${paid.id}/cancel`, {}, buyer.token)), 'ORDER_NOT_CANCELLABLE');
});

test('unpaid orders expire once and paid ones never do', async () => {
  const buyer = await newCustomer();
  const listing = await publish();
  const late = (await order(buyer, listing, 2)).body.data.order;
  const paid = (await order(buyer, listing, 3)).body.data.order;
  const fresh = (await order(buyer, listing, 1)).body.data.order;
  await pay(paid.id);
  await pool.query('UPDATE orders SET reserved_until = now() WHERE id = ANY($1)', [[late.id, paid.id]]);

  const counts = await Promise.all([expireUnpaidOrders(), expireUnpaidOrders()]);
  assert.equal(counts[0] + counts[1], 1);
  assert.equal(await stock(listing), 6);
  const view = async (id) => (await get(`/orders/${id}`, buyer.token)).body.data.order;
  const expired = await view(late.id);
  assert.equal(expired.payBefore, null);
  assert.deepEqual(expired.timeline.map((entry) => entry.status), ['PENDING_PAYMENT', 'EXPIRED']);
  assert.equal((await view(paid.id)).status, 'PAID');
  assert.equal((await view(fresh.id)).status, 'PENDING_PAYMENT');

  const filtered = await get('/orders?status=EXPIRED', buyer.token);
  assert.deepEqual(filtered.body.data.orders.map((item) => item.id), [late.id]);
  assert.equal((await get('/orders?pageSize=2', buyer.token)).body.data.total, 3);
});

test('a seller sees only paid orders and moves them forward step by step', async () => {
  const buyer = await newCustomer();
  const listing = await publish();
  const { id } = (await order(buyer, listing)).body.data.order;
  const path = `/sellers/me/orders/${id}`;
  const listed = async () =>
    (await get(`/sellers/me/orders?listingId=${listing.id}`, seller.token)).body.data.orders;
  const move = (status, token = seller.token) => patch(`${path}/status`, { status }, token);

  assert.deepEqual(await listed(), []);
  assert.equal((await move('PREPARING')).status, 404);
  await pay(id);

  const [seen] = await listed();
  assert.equal(seen.id, id);
  assert.equal(seen.customer.name, buyer.input.fullName);
  assert.equal(JSON.stringify(seen).includes('9876500000'), false);
  assert.equal(seen.deliveryAddress, undefined);

  const otherSeller = await newSeller();
  assert.equal((await move('PREPARING', otherSeller.token)).status, 404);
  assert.equal(code(await move('READY')), 'INVALID_STATUS_CHANGE');
  assert.equal((await move('DELIVERED')).status, 400);
  assert.equal((await move('PREPARING')).status, 200);
  const ready = await move('READY');
  assert.equal(ready.body.data.order.status, 'READY');
  assert.equal(code(await move('PREPARING')), 'INVALID_STATUS_CHANGE');

  const { rows } = await pool.query(
    'SELECT to_status, changed_by FROM order_status_history WHERE order_id = $1 ORDER BY id', [id]);
  assert.deepEqual(rows.at(-1), { to_status: 'READY', changed_by: seller.id });
});

test('a seller sees what to cook and the next delivery first', async () => {
  const cook = await newSeller();
  const buyer = await newCustomer();
  const day = (days) => indiaDate(new Date(Date.now() + days * 86_400_000));
  const food = (title, days) => publishFor(cook, { title, preparationDate: day(days), deliveryDate: day(days) });
  const [late, soon] = [await food('Thali', 5), await food('Upma', 3)];
  const paid = async (listing, quantity) => {
    const { id } = (await order(buyer, listing, quantity)).body.data.order;
    await pay(id);
    return id;
  };
  const ids = [await paid(late, 2), await paid(soon, 1), await paid(soon, 4)];
  await order(buyer, soon, 1); // Not paid, so it must not count.
  const overview = async () => (await get('/sellers/me/overview', cook.token)).body.data;

  assert.deepEqual(await overview(), {
    counts: { PAID: 3 },
    cooking: [
      { preparationDate: day(3), listingId: soon.id, status: 'PAID', title: 'Upma', quantity: 5, orders: 2 },
      { preparationDate: day(5), listingId: late.id, status: 'PAID', title: 'Thali', quantity: 2, orders: 1 },
    ],
  });
  const step = (id, status) => patch(`/sellers/me/orders/${id}/status`, { status }, cook.token);
  await step(ids[0], 'PREPARING');
  await step(ids[0], 'READY');
  assert.deepEqual((await overview()).counts, { PAID: 2, READY: 1 });
  assert.equal((await overview()).cooking.length, 1);

  const listed = (await get('/sellers/me/orders', cook.token)).body.data.orders.map(({ id }) => id);
  assert.deepEqual([listed.at(-1), listed.length], [ids[0], 3]);
  assert.equal((await get('/sellers/me', cook.token)).body.data.commissionBps, 1000);
  assert.equal((await get('/sellers/me/overview')).status, 401);
});
