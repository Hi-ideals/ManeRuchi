import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { get, loginAdmin, pool, post, put, resetDatabase } = await import('./helpers.js');
const { code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const { act, codeFor, deliver, newPartner, onTheRoad, paidOrder } = await import('./delivery-factories.js');
const { indiaDate } = await import('../src/utils/dates.js');

let admin;
let seller;
let customer;
let listing;
before(async () => {
  await resetDatabase();
  await pool.query(`UPDATE platform_settings SET delivery_charge_paise = 3000,
    reservation_minutes = 15, same_pin_area_only = TRUE, commission_bps = 1000`);
  [admin, seller, customer] = [await loginAdmin(), await newSeller(), await newCustomer()];
  listing = await publish(seller, { quantity: 500 });
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

const pay = (quantity) => paidOrder(razorpay, customer, listing, quantity);
const onOrder = (id, action, body) => post(`/admin/orders/${id}/${action}`, body, admin.token);
const detail = async (id) => (await get(`/admin/orders/${id}`, admin.token)).body.data.order;
const due = async (person) => (await get('/payouts/earnings', person.token)).body.data.duePaise;
const notified = async (person, type) =>
  (await get('/notifications?pageSize=100', person.token)).body.data.notifications
    .filter((item) => item.type === type).length;

test('every admin endpoint refuses other roles', async () => {
  const id = await pay();
  const paths = ['dashboard', 'reports?from=2026-01-01&to=2026-01-02', 'settings', 'users',
    `users/${seller.id}`, 'delivery-partners', 'listings', 'home', 'orders', `orders/${id}`, 'payments',
    'refunds', 'payouts', 'payouts/due', 'complaints'];
  for (const path of paths) {
    assert.equal((await get(`/admin/${path}`)).status, 401, path);
    assert.equal((await get(`/admin/${path}`, seller.token)).status, 403, path);
    assert.equal((await get(`/admin/${path}`, admin.token)).status, 200, path);
  }
});

test('a delivery is completed only with the code the customer holds', async () => {
  const partner = await newPartner(admin);
  const id = await pay();
  await onTheRoad(seller, partner, id);
  const secret = await codeFor(customer, id);
  assert.match(secret, /^\d{4}$/);

  const hidden = [
    await get(`/delivery/orders/${id}`, partner.token),
    await get(`/sellers/me/orders/${id}`, seller.token),
    await get(`/admin/orders/${id}`, admin.token),
  ];
  for (const res of hidden) assert.equal(JSON.stringify(res.body).toLowerCase().includes('deliverycode'), false);

  const wrong = secret === '0000' ? '1111' : '0000';
  assert.equal((await act(partner, id, 'deliver')).status, 400);
  assert.equal(code(await act(partner, id, 'deliver', { code: wrong })), 'WRONG_DELIVERY_CODE');
  assert.equal(await due(partner), 0);
  assert.equal((await act(partner, id, 'deliver', { code: secret })).status, 200);
  assert.equal(await due(partner), 3000);
  assert.equal(await codeFor(customer, id), null);
});

test('five wrong codes lock the delivery, even when sent together, and the admin can finish it', async () => {
  const partner = await newPartner(admin);
  const id = await pay();
  await onTheRoad(seller, partner, id);
  const secret = await codeFor(customer, id);
  const wrong = secret === '0000' ? '1111' : '0000';
  const tries = await Promise.all(Array.from({ length: 8 }, () => act(partner, id, 'deliver', { code: wrong })));
  assert.equal(tries.filter((res) => code(res) === 'WRONG_DELIVERY_CODE').length, 5);
  assert.equal(tries.filter((res) => code(res) === 'DELIVERY_CODE_LOCKED').length, 3);
  assert.equal(code(await act(partner, id, 'deliver', { code: secret })), 'DELIVERY_CODE_LOCKED');

  const done = await onOrder(id, 'complete', { reason: 'Customer confirmed by phone' });
  assert.equal(done.status, 200);
  assert.equal(done.body.data.order.status, 'DELIVERED');
  assert.equal(done.body.data.order.delivery.completedNote, 'Customer confirmed by phone');
  assert.equal(await due(partner), 3000);
  assert.equal((await onOrder(id, 'complete', { reason: 'Again' })).status, 409);
});

test('admin assigns an unclaimed order and moves it in an emergency', async () => {
  const [first, second] = [await newPartner(admin), await newPartner(admin, { online: false })];
  const id = await pay();
  const unassigned = async () =>
    (await get('/admin/orders?unassigned=true&pageSize=100', admin.token)).body.data.orders.map((o) => o.id);
  assert.ok((await unassigned()).includes(id));

  const overdue = async () =>
    (await get('/admin/orders?overdue=true&pageSize=100', admin.token)).body.data.orders.map((o) => o.id);
  const deliverIn = (days) => pool.query(
    `UPDATE orders SET preparation_date = d, delivery_date = d
     FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date + $2::int AS d) day WHERE id = $1`, [id, days]);
  await deliverIn(0);
  assert.equal((await overdue()).includes(id), false);
  await deliverIn(-1);
  assert.ok((await overdue()).includes(id));
  await deliverIn(2);

  assert.equal((await onOrder(id, 'assign', { partnerId: seller.id, reason: 'Test' })).status, 404);
  assert.equal((await onOrder(id, 'assign', { partnerId: first.id, reason: 'Nobody accepted' })).status, 200);
  assert.equal((await unassigned()).includes(id), false);
  assert.equal(code(await onOrder(id, 'assign', { partnerId: first.id, reason: 'Again' })), 'ALREADY_ASSIGNED');

  await onTheRoad(seller, first, id);
  const moved = await onOrder(id, 'assign', { partnerId: second.id, reason: 'Scooter broke down' });
  assert.equal(moved.body.data.order.delivery.status, 'PICKED_UP');
  assert.equal((await act(first, id, 'deliver', { code: await codeFor(customer, id) })).status, 404);
  assert.equal((await act(second, id, 'deliver', { code: await codeFor(customer, id) })).status, 200);
  assert.deepEqual([await due(first), await due(second)], [0, 3000]);

  const { deliveryEvents } = await detail(id);
  assert.deepEqual(deliveryEvents.map((e) => [e.event, e.partner]), [
    ['ASSIGNED', first.input.fullName], ['REMOVED', first.input.fullName], ['ASSIGNED', second.input.fullName],
  ]);
  assert.equal(await notified(first, 'DELIVERY_REMOVED'), 1);
  assert.equal(await notified(second, 'DELIVERY_ASSIGNED'), 1);
  assert.equal(code(await onOrder(id, 'assign', { partnerId: first.id, reason: 'Late' })), 'DELIVERY_FINISHED');
});

test('an accepted delivery can be offered to everyone again', async () => {
  const [first, second] = [await newPartner(admin), await newPartner(admin)];
  const id = await pay();
  assert.equal(code(await onOrder(id, 'reopen', { reason: 'Not yet' })), 'DELIVERY_NOT_ACCEPTED');
  await act(first, id, 'accept');
  assert.equal((await onOrder(id, 'reopen', { reason: 'Partner is ill' })).status, 200);
  assert.equal((await get(`/delivery/orders/${id}`, first.token)).status, 404);
  const requests = (await get('/notifications?pageSize=100', first.token)).body.data.notifications
    .filter((item) => item.type === 'DELIVERY_REQUEST' && item.orderId === id);
  assert.equal(requests.length, 1);
  assert.equal((await act(second, id, 'accept')).status, 200);
});

test('a delivered order can be refunded once, partly at the seller\'s cost', async () => {
  const partner = await newPartner(admin);
  const cook = await newSeller();
  const food = await publish(cook);
  const id = await paidOrder(razorpay, customer, food, 2);
  const refund = (body) => onOrder(id, 'refund', { reason: 'Food was cold', ...body });
  assert.equal(code(await refund({ amountPaise: 5000 })), 'NOT_DELIVERED');
  await deliver(cook, customer, partner, id);
  assert.equal(await due(cook), 14400);

  assert.equal(code(await refund({ amountPaise: 19001 })), 'REFUND_TOO_HIGH');
  assert.equal(code(await refund({ amountPaise: 8000, sellerDeductionPaise: 14401 })), 'DEDUCTION_TOO_HIGH');
  const results = await Promise.all([
    refund({ amountPaise: 8000, sellerDeductionPaise: 4400 }),
    refund({ amountPaise: 8000, sellerDeductionPaise: 4400 }),
  ]);
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
  assert.equal(await due(cook), 10000);
  assert.equal(await due(partner), 3000);
  const seen = (await get(`/orders/${id}`, customer.token)).body.data.order;
  assert.deepEqual([seen.status, seen.refund], ['DELIVERED', { status: 'PENDING', amountPaise: 8000 }]);
  assert.equal([...razorpay.refunds.values()].at(-1).amount, 8000);

  const paidSeller = await paidOrder(razorpay, customer, food);
  await deliver(cook, customer, partner, paidSeller);
  await put('/payouts/account', { currentPassword: cook.input.password, holderName: 'Cook', upiId: 'cook@upi' }, cook.token);
  const owed = (await get('/admin/payouts/due?pageSize=100', admin.token)).body.data.due.find((d) => d.userId === cook.id);
  assert.equal(owed.amountPaise, 17200);
  assert.equal((await post('/admin/payouts', {
    userId: cook.id, earningIds: owed.earningIds, amountPaise: 17200, method: 'UPI', reference: 'UPI-900',
  }, admin.token)).status, 201);
  const late = { reason: 'Complaint', amountPaise: 1000 };
  assert.equal(code(await onOrder(paidSeller, 'refund', { ...late, sellerDeductionPaise: 500 })), 'SELLER_ALREADY_PAID');
  assert.equal((await onOrder(paidSeller, 'refund', late)).status, 200);
});

test('the admin can cancel even on the road, and nobody earns', async () => {
  const partner = await newPartner(admin);
  const id = await pay();
  await onTheRoad(seller, partner, id);
  const res = await onOrder(id, 'cancel', { reason: 'Food was spilled' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.order.payments[0].refund.amountPaise, 11000);
  assert.equal(await due(partner), 0);
  assert.equal((await act(partner, id, 'deliver', { code: '1234' })).status, 409);
});

test('people in an order can complain, talk to the admin and get an answer', async () => {
  const partner = await newPartner(admin);
  const id = await pay();
  const raise = (person, orderId = id) =>
    post('/complaints', { orderId, message: 'The food never arrived' }, person.token);
  const unpaid = (await order(customer, listing)).body.data.order.id;
  assert.equal((await raise(customer, unpaid)).status, 404);
  assert.equal((await raise(partner)).status, 404);
  assert.equal((await raise(admin)).status, 403);

  const raised = await raise(customer);
  assert.equal(raised.status, 201);
  const complaint = raised.body.data.complaint;
  assert.equal(complaint.raisedAs, 'CUSTOMER');
  assert.equal((await raise(customer)).status, 409);
  assert.equal((await raise(seller)).body.data.complaint.raisedAs, 'SELLER');
  assert.ok((await notified(admin, 'COMPLAINT_OPENED')) >= 2);

  const path = `/complaints/${complaint.id}`;
  assert.equal((await get(path, seller.token)).status, 404);
  assert.equal((await post(`${path}/messages`, { message: 'Let me in please' }, seller.token)).status, 404);
  await post(`/admin${path}/messages`, { message: 'We are checking' }, admin.token);
  await post(`${path}/messages`, { message: 'Thank you so much' }, customer.token);
  const solved = await post(`/admin${path}/resolve`, { message: 'Your money was refunded' }, admin.token);
  assert.equal(solved.body.data.complaint.status, 'RESOLVED');
  const mine = (await get(path, customer.token)).body.data.complaint;
  assert.deepEqual(mine.messages.map((m) => m.fromAdmin), [false, true, false, true]);
  assert.equal(code(await post(`${path}/messages`, { message: 'One more thing' }, customer.token)), 'COMPLAINT_RESOLVED');
  assert.equal(await notified(customer, 'COMPLAINT_RESOLVED'), 1);
  assert.equal((await raise(customer)).status, 201);
});

test('users, sellers, partners, orders and payments can be searched', async () => {
  const find = async (path, key) => (await get(`/admin/${path}`, admin.token)).body.data[key];
  const q = encodeURIComponent(customer.input.email);
  assert.deepEqual((await find(`users?q=${q}`, 'users')).map((u) => u.id), [customer.id]);
  const sellers = await find('users?sellersOnly=true&pageSize=100', 'users');
  assert.ok(sellers.length && sellers.every((u) => u.kitchenName));
  assert.ok((await find('users?role=ADMIN', 'users')).every((u) => u.role === 'ADMIN'));
  const user = await find(`users/${seller.id}`, 'user');
  assert.equal(user.seller.kitchenName, 'Asha Kitchen');
  assert.ok(user.sales.count > 0);
  assert.equal(JSON.stringify(user).includes('password'), false);
  assert.ok((await find('delivery-partners?online=true', 'partners')).every((p) => p.isOnline));

  const id = await pay(3);
  const { orderNumber, payments, customer: buyer } = await detail(id);
  assert.equal(buyer.phone, customer.input.phone);
  assert.deepEqual((await find(`orders?q=${orderNumber}`, 'orders')).map((o) => o.id), [id]);
  const [payment] = await find(`payments?q=${payments[0].razorpayPaymentId}`, 'payments');
  assert.deepEqual([payment.orderId, payment.amountPaise], [id, 27000]);
});

test('admin removes and restores a listing, and the seller learns why', async () => {
  const food = await publish(seller, { title: 'Suspicious Soup' });
  const act = (action, body) => post(`/admin/listings/${food.id}/${action}`, body, admin.token);
  assert.equal((await act('remove', {})).status, 400);
  assert.equal((await act('remove', { reason: 'Wrong photo' })).status, 200);
  assert.equal((await get(`/listings/${food.id}`)).status, 404);
  const path = `/sellers/me/listings/${food.id}`;
  const own = (await get(path, seller.token)).body.data.listing;
  assert.deepEqual([own.status, own.removalReason], ['REMOVED', 'Wrong photo']);
  assert.equal(code(await post(`${path}/publish`, {}, seller.token)), 'LISTING_REMOVED');
  assert.equal((await act('restore', {})).status, 200);
  assert.equal((await act('restore', {})).status, 409);
  assert.equal((await get(path, seller.token)).body.data.listing.status, 'CLOSED');
  const found = (await get('/admin/listings?q=suspicious', admin.token)).body.data.listings;
  assert.deepEqual(found.map((item) => item.id), [food.id]);
});

test('settings change new orders only', async () => {
  const before = (await order(customer, listing)).body.data.order;
  const { settings } = (await get('/admin/settings', admin.token)).body.data;
  assert.deepEqual(settings, {
    deliveryChargePaise: 3000, reservationMinutes: 15, samePinAreaOnly: true, commissionBps: 1000,
  });
  const save = (extra) => put('/admin/settings', { ...settings, ...extra }, admin.token);
  assert.equal((await save({ commissionBps: 9000 })).status, 400);
  assert.equal((await save({ deliveryChargePaise: 4000, samePinAreaOnly: false })).status, 200);

  const quote = await post('/orders/quote', { listingId: listing.id, quantity: 1 }, customer.token);
  assert.equal(quote.body.data.quote.totalPaise, 12000);
  const farAway = await newCustomer({ pincode: '570001' });
  assert.equal((await order(farAway, listing, 1, { expectedTotalPaise: 12000 })).status, 201);
  assert.equal((await get(`/orders/${before.id}`, customer.token)).body.data.order.totalPaise, 11000);
  assert.equal((await save({})).status, 200);
});

test('the dashboard and reports add up', async () => {
  const today = indiaDate();
  const { rows } = await pool.query(`SELECT count(*) AS n, sum(total_paise) AS total,
    sum(commission_paise) AS commission FROM orders WHERE paid_at IS NOT NULL AND status <> 'CANCELLED'`);
  const dashboard = (await get('/admin/dashboard', admin.token)).body.data;
  assert.deepEqual(
    [dashboard.allTime.orders, dashboard.allTime.salesPaise, dashboard.allTime.commissionPaise],
    [rows[0].n, rows[0].total, rows[0].commission],
  );
  assert.deepEqual(dashboard.today, dashboard.allTime);
  assert.ok(dashboard.attention.openComplaints >= 1);

  const report = (await get(`/admin/reports?from=${today}&to=${today}`, admin.token)).body.data;
  assert.equal(report.summary.salesPaise, rows[0].total);
  assert.equal(report.summary.cancelledOrders, 1);
  assert.equal(report.summary.salesPaise, report.summary.foodPaise + report.summary.deliveryPaise);
  assert.deepEqual(report.daily.map((day) => [day.date, day.salesPaise]), [[today, rows[0].total]]);
  assert.equal(report.topFood[0].title, 'Masala Dosa');

  const quiet = (await get('/admin/reports?from=2025-01-30&to=2025-02-02', admin.token)).body.data;
  assert.deepEqual(quiet.daily.map((day) => [day.date, day.orders]),
    [['2025-01-30', 0], ['2025-01-31', 0], ['2025-02-01', 0], ['2025-02-02', 0]]);
  assert.equal((await get('/admin/reports?from=2026-02-01&to=2026-01-01', admin.token)).status, 400);
  assert.equal((await get('/admin/reports?from=2020-01-01&to=2026-01-01', admin.token)).status, 400);
});
