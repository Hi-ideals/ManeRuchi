import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { app, get, loginAdmin, pool, put, request, resetDatabase } from './helpers.js';
import { code, newCustomer, newSeller, order, publish } from './factories.js';

const { setPushSender } = await import('../src/modules/notifications/push.service.js');

// Records every phone alert instead of sending it. `answer` lets a test play the push service.
const sent = [];
let answer = async () => ({ statusCode: 201 });
const restore = setPushSender(async (subscription, payload) => {
  sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) });
  return answer(subscription);
});

let seller;
let food;
before(async () => {
  await resetDatabase();
  seller = await newSeller();
  food = await publish(seller, { title: 'Holige', quantity: 20 });
});
after(() => {
  restore();
  return pool.end();
});

let devices = 0;
function device(host = 'fcm.googleapis.com') {
  devices += 1;
  return {
    endpoint: `https://${host}/fcm/send/device-${devices}`,
    keys: { p256dh: `p256dh-key-${devices}`, auth: `auth-${devices}` },
  };
}
const subscribe = (person, subscription) => put('/notifications/push', subscription, person.token);
const unsubscribe = (person, endpoint) => request(app).delete('/api/v1/notifications/push')
  .set('Authorization', `Bearer ${person.token}`).send({ endpoint });
const check = async (person, endpoint) => (await request(app).post('/api/v1/notifications/push/check')
  .set('Authorization', `Bearer ${person.token}`).send({ endpoint })).body.data.active;

/** Something that notifies the seller: a customer rating a delivered order. */
async function reviewFor(listing = food) {
  const customer = await newCustomer();
  const { id } = (await order(customer, listing)).body.data.order;
  await pool.query("UPDATE orders SET status = 'DELIVERED', paid_at = now() WHERE id = $1", [id]);
  await put(`/orders/${id}/review`, { rating: 5 }, customer.token);
  return id;
}
// Alerts go out after the change is saved, without holding up the request.
async function waitFor(condition) {
  for (let i = 0; i < 50 && !condition(); i += 1) await new Promise((r) => { setTimeout(r, 20); });
  assert.ok(condition(), 'timed out waiting');
}

test('only a signed-in person gets the key, and only real push services are accepted', async () => {
  assert.equal((await get('/notifications/push')).status, 401);
  const key = (await get('/notifications/push', seller.token)).body.data;
  assert.equal(key.enabled, true);
  assert.match(key.publicKey, /^[\w-]{80,}$/);

  for (const endpoint of [
    'http://fcm.googleapis.com/fcm/send/x', // not https
    'https://localhost/push',
    'https://127.0.0.1/push',
    'https://evil.example.com/push',
    'https://googleapis.com.evil.example/push',
    'https://fcm.googleapis.com:8443/push',
  ]) {
    const res = await subscribe(seller, { ...device(), endpoint });
    assert.equal(res.status, 400, endpoint);
  }
  for (const host of ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-par02p.notify.windows.com']) {
    assert.equal((await subscribe(seller, device(host))).status, 204, host);
  }
  await pool.query('DELETE FROM push_subscriptions');
});

test('a phone is kept for whoever signed in last, and can be turned off', async () => {
  const [a, b] = [await newCustomer(), await newCustomer()];
  const phone = device();
  await subscribe(a, phone);
  await subscribe(a, phone); // Saving twice keeps one row.
  assert.equal(await check(a, phone.endpoint), true);
  assert.equal(await check(b, phone.endpoint), false);

  await subscribe(b, phone); // Someone else signs in on the same phone.
  assert.equal(await check(a, phone.endpoint), false);
  assert.equal(await check(b, phone.endpoint), true);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM push_subscriptions WHERE endpoint = $1', [phone.endpoint]);
  assert.equal(rows[0].n, 1);

  assert.equal((await unsubscribe(a, phone.endpoint)).status, 204, 'not theirs: nothing happens');
  assert.equal(await check(b, phone.endpoint), true);
  assert.equal((await unsubscribe(b, phone.endpoint)).status, 204);
  assert.equal(await check(b, phone.endpoint), false);
});

test('the seller’s phones get the alert, and a tap opens the right notification', async () => {
  const [phone, tablet] = [device(), device('updates.push.services.mozilla.com')];
  await subscribe(seller, phone);
  await subscribe(seller, tablet);
  sent.length = 0;

  const orderId = await reviewFor();
  await waitFor(() => sent.length === 2);
  assert.deepEqual(sent.map((s) => s.endpoint).sort(), [phone.endpoint, tablet.endpoint].sort());
  const [alert] = sent;
  assert.match(alert.title, /Holige/);
  assert.equal(alert.tag, `order-${orderId}`);
  const id = alert.url.match(/^\/notification\/([\w-]+)$/)[1];

  const opened = (await get(`/notifications/${id}`, seller.token)).body.data.notification;
  assert.deepEqual([opened.type, opened.orderId, opened.listingId], ['REVIEW_RECEIVED', orderId, food.id]);
  const stranger = await newCustomer();
  assert.equal(code(await get(`/notifications/${id}`, stranger.token)), 'NOT_FOUND');
  await pool.query('DELETE FROM push_subscriptions');
});

test('a phone that removed the app is forgotten; other failures keep it', async () => {
  const [gone, flaky] = [device(), device()];
  await subscribe(seller, gone);
  await subscribe(seller, flaky);
  answer = async ({ endpoint }) => {
    const error = new Error('push service said no');
    error.statusCode = endpoint === gone.endpoint ? 410 : 500;
    throw error;
  };
  const quiet = console.error;
  console.error = () => {};
  try {
    sent.length = 0;
    await reviewFor();
    await waitFor(() => sent.length === 2);
    await new Promise((r) => { setTimeout(r, 100); });
  } finally {
    console.error = quiet;
    answer = async () => ({ statusCode: 201 });
  }
  assert.equal(await check(seller, gone.endpoint), false);
  assert.equal(await check(seller, flaky.endpoint), true);
  await pool.query('DELETE FROM push_subscriptions');
});

test('blocking someone stops alerts to their phones', async () => {
  const customer = await newCustomer();
  const phone = device();
  await subscribe(customer, phone);
  const admin = await loginAdmin();
  const res = await request(app).patch(`/api/v1/admin/users/${customer.id}/status`)
    .set('Authorization', `Bearer ${admin.token}`).send({ status: 'BLOCKED' });
  assert.equal(res.status, 200);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = $1', [customer.id]);
  assert.equal(rows[0].n, 0);
});

test('a test alert goes only to the device that asked for it', async () => {
  const [mine, other] = [device(), device()];
  const customer = await newCustomer();
  await subscribe(customer, mine);
  await subscribe(customer, other);
  const test = (person, endpoint) => request(app).post('/api/v1/notifications/push/test')
    .set('Authorization', `Bearer ${person.token}`).send({ endpoint });
  sent.length = 0;
  assert.equal((await test(customer, mine.endpoint)).body.data.sent, true);
  assert.deepEqual(sent.map((s) => [s.endpoint, s.title]), [[mine.endpoint, 'Test alert ✅']]);

  const stranger = await newCustomer();
  assert.equal((await test(stranger, mine.endpoint)).body.data.sent, false, 'not their device');
  assert.equal(sent.length, 1);
  await pool.query('DELETE FROM push_subscriptions');
});
