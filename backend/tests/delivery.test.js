import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const {
  PASSWORD, app, get, loginAdmin, patch, pool, post, registerPartner, resetDatabase,
} = await import('./helpers.js');
const { code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const { startRealtime, stopRealtime } = await import('../src/realtime.js');
const shared = await import('./delivery-factories.js');

let url;
let admin;
let seller;
let customer;
let listing;
const sockets = [];
before(async () => {
  await resetDatabase();
  const server = createServer(app);
  startRealtime(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
  [admin, seller, customer] = [await loginAdmin(), await newSeller(), await newCustomer()];
  listing = await publish(seller, { quantity: 200 });
});
after(async () => {
  for (const socket of sockets) socket.disconnect();
  await stopRealtime();
  razorpay.stop();
  await pool.end();
});

/** Connects like a browser and collects everything received. */
async function listen(token) {
  const socket = connect(url, { auth: { token }, reconnection: false, forceNew: true });
  sockets.push(socket);
  const received = [];
  socket.onAny((event, data) => received.push({ event, ...data }));
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return { socket, received };
}
async function until(check, message) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(`Timed out: ${message}`);
}

const newPartner = (options) => shared.newPartner(admin, options);
const paidOrder = () => shared.paidOrder(razorpay, customer, listing);
const cook = (id) => shared.cook(seller, id);
const { act, codeFor, makeToday } = shared;
const requestIds = async (partner) =>
  (await get('/delivery/requests', partner.token)).body.data.requests.map((item) => item.orderId);
const messages = async (person) =>
  (await get('/notifications?pageSize=100', person.token)).body.data.notifications;
test('live connections need a valid login and end when the account is blocked', async () => {
  await assert.rejects(listen('nonsense'), (error) => error.data.code === 'UNAUTHORIZED');
  await assert.rejects(listen(undefined), (error) => error.data.code === 'UNAUTHORIZED');

  const partner = await newPartner();
  const live = await listen(partner.token);
  await patch(`/admin/users/${partner.id}/status`, { status: 'BLOCKED' }, admin.token);
  await until(() => !live.socket.connected, 'blocked socket closes');
  await assert.rejects(listen(partner.token));
});

test('a request reaches only online, approved partners in the area, and only after payment', async () => {
  const near = await newPartner();
  const offline = await newPartner({ online: false });
  const far = await newPartner({ pincode: '570001' });
  const waiting = await registerPartner();
  const live = await listen(near.token);

  const unpaid = (await order(customer, listing)).body.data.order;
  assert.equal((await requestIds(near)).includes(unpaid.id), false);
  assert.equal((await act(near, unpaid.id, 'accept')).status, 404);

  const id = await paidOrder();
  await until(() => live.received.some((m) => m.type === 'DELIVERY_REQUEST' && m.orderId === id), 'live request');
  const told = async (partner) => (await messages(partner)).some((m) => m.orderId === id);
  assert.deepEqual(
    [await told(near), await told(offline), await told(far), await told(waiting)],
    [true, false, false, false],
  );
  assert.ok((await requestIds(near)).includes(id));
  assert.deepEqual(await requestIds(offline), []);
  assert.deepEqual(await requestIds(far), []);
  assert.equal(code(await get('/delivery/requests', waiting.token)), 'PARTNER_NOT_APPROVED');
  assert.equal(code(await act(offline, id, 'accept')), 'PARTNER_OFFLINE');
  assert.equal(code(await act(far, id, 'accept')), 'OUTSIDE_AREA');

  // Someone who comes online later still finds the open request.
  await patch('/delivery/availability', { isOnline: true }, offline.token);
  assert.ok((await requestIds(offline)).includes(id));

  const shown = (await get('/delivery/requests', near.token)).body.data.requests.find((r) => r.orderId === id);
  assert.equal(shown.earningPaise, 3000);
  assert.equal(JSON.stringify(shown).includes('9876500000'), false);
  assert.equal(JSON.stringify(shown).includes('Malleshwaram'), false);
});

test('when many partners accept at once, exactly one gets the order', async () => {
  const partners = await Promise.all(Array.from({ length: 8 }, () => newPartner()));
  const watcher = await listen(partners[0].token);
  const id = await paidOrder();
  const results = await Promise.all(partners.map((partner) => act(partner, id, 'accept')));
  const winners = results.filter((res) => res.status === 200);
  assert.equal(winners.length, 1);
  assert.equal(results.filter((res) => code(res) === 'DELIVERY_TAKEN').length, 7);
  await until(() => watcher.received.some((m) => m.event === 'delivery:closed' && m.orderId === id), 'request closes');

  const winner = partners[results.indexOf(winners[0])];
  const loser = partners[results.findIndex((res) => res.status === 409)];
  assert.equal((await act(winner, id, 'accept')).status, 200);
  assert.equal(winners[0].body.data.delivery.drop.phone, '9876500000');
  assert.match(winners[0].body.data.delivery.pickup.address, /Jayanagar/);
  assert.equal((await get(`/delivery/orders/${id}`, loser.token)).status, 404);
  assert.equal((await act(loser, id, 'pickup')).status, 404);
  assert.deepEqual((await requestIds(loser)).includes(id), false);
  const { rows } = await pool.query('SELECT partner_id, event FROM delivery_events WHERE order_id = $1', [id]);
  assert.deepEqual(rows, [{ partner_id: winner.id, event: 'ACCEPTED' }]);
});

test('an order goes from payment to delivery, and then the money is due', async () => {
  const partner = await newPartner();
  const live = await listen(customer.token);
  const id = await paidOrder();
  await act(partner, id, 'accept');

  const seen = (await get(`/orders/${id}`, customer.token)).body.data.order;
  assert.equal(seen.deliveryPartner.name, partner.input.fullName);
  assert.equal(seen.deliveryPartner.phone, partner.input.phone);

  await makeToday(id);
  assert.equal(code(await act(partner, id, 'pickup')), 'INVALID_STATUS_CHANGE');
  await cook(id);
  const secret = { code: await codeFor(customer, id) };
  assert.equal(code(await act(partner, id, 'deliver', secret)), 'INVALID_STATUS_CHANGE');
  // Going offline does not release the partner from an accepted delivery.
  await patch('/delivery/availability', { isOnline: false }, partner.token);
  assert.equal((await act(partner, id, 'pickup')).body.data.delivery.status, 'PICKED_UP');

  const done = await Promise.all([act(partner, id, 'deliver', secret), act(partner, id, 'deliver', secret)]);
  assert.deepEqual(done.map((res) => res.status).sort(), [200, 409]);
  const finished = done.find((res) => res.status === 200).body.data.delivery;
  assert.equal(finished.status, 'DELIVERED');
  assert.equal(finished.drop.phone, undefined);

  const after = (await get(`/orders/${id}`, customer.token)).body.data.order;
  assert.deepEqual(after.timeline.map((entry) => entry.status),
    ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED']);
  assert.equal(after.deliveryPartner.phone, null);
  assert.equal((await get('/payouts/earnings', partner.token)).body.data.duePaise, 3000);
  assert.equal((await get('/payouts/earnings', seller.token)).body.data.duePaise, 7200);

  const about = async (person) =>
    (await get('/notifications', person.token)).body.data.notifications.find((m) => m.orderId === id);
  assert.equal((await about(customer)).asSeller, false);
  assert.equal((await about(seller)).asSeller, true);
  assert.equal(live.received.find((m) => m.orderId === id).asSeller, false);

  const types = () => live.received.filter((m) => m.orderId === id).map((m) => m.type);
  await until(() => types().includes('ORDER_DELIVERED'), 'customer hears about delivery');
  assert.deepEqual(types(), ['ORDER_PAID', 'DELIVERY_ACCEPTED', 'ORDER_PREPARING', 'ORDER_READY',
    'ORDER_OUT_FOR_DELIVERY', 'ORDER_DELIVERED']);

  const list = async (view) => (await get(`/delivery/orders?view=${view}`, partner.token)).body.data;
  assert.equal((await list('active')).total, 0);
  assert.equal((await list('history')).deliveries[0].orderId, id);
});

test('food cannot be picked up before its delivery date', async () => {
  const partner = await newPartner();
  const id = await paidOrder();
  await act(partner, id, 'accept');
  await cook(id);
  assert.equal(code(await act(partner, id, 'pickup')), 'TOO_EARLY');
});

test('cancelling tells the partner and closes the delivery', async () => {
  const partner = await newPartner();
  const open = await paidOrder();
  const accepted = await paidOrder();
  await act(partner, accepted, 'accept');
  for (const id of [open, accepted]) {
    assert.equal((await post(`/admin/orders/${id}/cancel`, { reason: 'Kitchen closed' }, admin.token)).status, 200);
  }
  assert.equal(code(await act(partner, open, 'accept')), 'DELIVERY_TAKEN');
  assert.equal(code(await act(partner, accepted, 'accept')), 'DELIVERY_TAKEN');
  assert.equal((await act(partner, accepted, 'pickup')).status, 409);
  assert.ok((await messages(partner)).some((m) => m.type === 'ORDER_CANCELLED' && m.orderId === accepted));
  const gone = (await get(`/delivery/orders/${accepted}`, partner.token)).body.data.delivery;
  assert.equal(gone.status, 'CANCELLED');
  assert.equal(gone.drop.phone, undefined);
});

test('notifications are private and can be marked as read', async () => {
  const partner = await newPartner();
  const [approval] = await messages(partner);
  assert.equal(approval.type, 'PARTNER_APPROVED');
  await paidOrder();
  const unread = async () =>
    (await get('/notifications?unreadOnly=true', partner.token)).body.data.unreadCount;
  assert.equal(await unread(), 2);
  assert.equal((await post(`/notifications/${approval.id}/read`, {}, customer.token)).status, 404);
  assert.equal((await post(`/notifications/${approval.id}/read`, {}, partner.token)).status, 204);
  assert.equal(await unread(), 1);
  assert.equal((await post('/notifications/read-all', {}, partner.token)).status, 204);
  assert.equal(await unread(), 0);
  assert.equal((await get('/notifications')).status, 401);
});

test('changing the password ends live connections', async () => {
  const partner = await newPartner();
  const live = await listen(partner.token);
  await post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Changed456' }, partner.token);
  await until(() => !live.socket.connected, 'old socket closes');
});

test('a delivery whose day has passed is no longer offered, and the admin sees it as late', async () => {
  const partner = await newPartner();
  const id = await paidOrder();
  assert.ok((await requestIds(partner)).includes(id));
  await pool.query("UPDATE orders SET delivery_date = delivery_date - 3, preparation_date = preparation_date - 3 WHERE id = $1", [id]);
  assert.ok(!(await requestIds(partner)).includes(id), 'yesterday is not a request any more');
  assert.equal(code(await post(`/delivery/orders/${id}/accept`, {}, partner.token)), 'DELIVERY_DAY_PASSED');
  const late = (await get('/admin/orders?overdue=true&pageSize=100', admin.token)).body.data.orders;
  assert.ok(late.some((item) => item.id === id), 'the admin has it in the late list');
});
