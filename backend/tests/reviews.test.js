import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { del, get, loginAdmin, pool, put, resetDatabase } from './helpers.js';
import { code, newCustomer, newSeller, order, publish } from './factories.js';

let seller;
let food;
before(async () => {
  await resetDatabase();
  seller = await newSeller();
  food = await publish(seller, { title: 'Ragi Mudde', quantity: 20 });
});
after(() => pool.end());

/** An order the customer has already received. */
async function finishedOrder(customer, listing = food) {
  const { id } = (await order(customer, listing)).body.data.order;
  await pool.query("UPDATE orders SET status = 'DELIVERED', paid_at = now() WHERE id = $1", [id]);
  return id;
}
const rate = (customer, orderId, body) => put(`/orders/${orderId}/review`, body, customer.token);

test('food can be rated only once it reached the customer who ordered it', async () => {
  const [customer, other] = [await newCustomer(), await newCustomer()];
  const { id: waiting } = (await order(customer, food)).body.data.order;
  assert.equal(code(await rate(customer, waiting, { rating: 5 })), 'ORDER_NOT_FINISHED');

  const done = await finishedOrder(customer);
  assert.equal(code(await rate(other, done, { rating: 1 })), 'NOT_FOUND', 'not someone else’s order');
  assert.equal((await rate(customer, done, { rating: 6 })).body.error.details[0].field, 'rating');
  assert.equal((await rate(customer, done, { rating: 0 })).status, 400);

  const res = await rate(customer, done, { rating: 4, comment: '  Soft and fresh  ' });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.data.review.rating, res.body.data.review.comment], [4, 'Soft and fresh']);

  const seen = (await get(`/orders/${done}`, customer.token)).body.data.order;
  assert.equal(seen.review.rating, 4);
  const told = (await get('/notifications', seller.token)).body.data.notifications;
  assert.ok(told.some((item) => item.type === 'REVIEW_RECEIVED' && item.title.includes('Ragi Mudde')));
});

test('a customer can change or take back their review, and the kitchen is told only once', async () => {
  const customer = await newCustomer();
  const done = await finishedOrder(customer);
  await rate(customer, done, { rating: 2 });
  const changed = await rate(customer, done, { rating: 5, comment: 'Better than I said' });
  assert.equal(changed.body.data.review.rating, 5);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM reviews WHERE order_id = $1', [done]);
  assert.equal(rows[0].n, 1, 'one review per order');
  const { rows: told } = await pool.query(
    "SELECT count(*)::int AS n FROM notifications WHERE type = 'REVIEW_RECEIVED' AND order_id = $1", [done]);
  assert.equal(told[0].n, 1);

  assert.equal((await del(`/orders/${done}/review`, customer.token)).status, 204);
  assert.equal((await get(`/orders/${done}`, customer.token)).body.data.order.review, null);
  assert.equal(code(await del(`/orders/${done}/review`, customer.token)), 'NOT_FOUND');
});

test('stars show on the dish, on the same dish sold again, and on the kitchen', async () => {
  const fresh = await newSeller();
  const dosa = await publish(fresh, { title: 'Benne Dosa', quantity: 20 });
  const [a, b] = [await newCustomer(), await newCustomer()];
  await pool.query("UPDATE users SET full_name = 'Ravi Kumar' WHERE id = $1", [a.id]);
  await pool.query("UPDATE users SET full_name = 'Meena' WHERE id = $1", [b.id]);
  await rate(a, await finishedOrder(a, dosa), { rating: 5, comment: 'Crispy and buttery' });
  await rate(b, await finishedOrder(b, dosa), { rating: 4 });

  const listing = (await get(`/listings/${dosa.id}`)).body.data.listing;
  assert.deepEqual(listing.rating, { average: 4.5, count: 2 });

  // The cook puts the same dish on sale again: its stars come along.
  const again = await publish(fresh, { title: 'benne dosa', quantity: 5 });
  assert.equal((await get(`/listings/${again.id}`)).body.data.listing.rating.count, 2);

  const { summary, reviews } = (await get(`/listings/${again.id}/reviews`)).body.data;
  assert.equal(summary.average, 4.5);
  assert.deepEqual(summary.stars.map((s) => s.count), [1, 1, 0, 0, 0]);
  assert.equal(reviews[0].comment, 'Crispy and buttery', 'reviews with words come first');
  assert.equal(reviews[0].customerName, 'Ravi K.', 'only a first name and an initial');
  assert.equal(reviews[1].customerName, 'Meena');
  assert.equal(reviews[0].customerId, undefined);

  const kitchen = (await get(`/sellers/${fresh.id}`)).body.data;
  assert.deepEqual((kitchen.seller ?? kitchen.kitchen ?? kitchen).rating, { average: 4.5, count: 2 });
  assert.equal((await get(`/sellers/${fresh.id}/reviews`)).body.data.total, 2);

  const unrated = await publish(fresh, { title: 'Kesari Bath' });
  assert.deepEqual((await get(`/listings/${unrated.id}`)).body.data.listing.rating, { average: null, count: 0 });
});

test('the admin can see every review and remove one', async () => {
  const admin = await loginAdmin();
  const customer = await newCustomer();
  await rate(customer, await finishedOrder(customer), { rating: 1, comment: 'Rude words here' });
  const list = (await get('/admin/reviews?rating=1', admin.token)).body.data;
  const found = list.reviews.find((r) => r.comment === 'Rude words here');
  assert.ok(found);
  assert.equal(found.seller.kitchenName.length > 0, true);
  assert.equal(code(await get('/admin/reviews', customer.token)), 'FORBIDDEN');
  assert.equal((await del(`/admin/reviews/${found.id}`, admin.token)).status, 204);
  assert.equal(code(await del(`/admin/reviews/${found.id}`, admin.token)), 'NOT_FOUND');
});
