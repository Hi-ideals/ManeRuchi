import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

// The address must be known before the application reads its environment.
const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { app, get, loginAdmin, pool, post, request, resetDatabase } = await import('./helpers.js');
const { code, newCustomer, newSeller, order, publish, stock } = await import('./factories.js');
const { expireUnpaidOrders } = await import('../src/modules/orders/orders.service.js');
const { processDueRefunds } = await import('../src/modules/payments/refunds.service.js');

const hmac = (secret, text) => createHmac('sha256', secret).update(text).digest('hex');
const sign = (orderId, paymentId) => hmac(process.env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`);

function webhook(event, entities, signature) {
  const body = JSON.stringify({
    event,
    payload: Object.fromEntries(Object.entries(entities).map(([key, entity]) => [key, { entity }])),
  });
  return request(app)
    .post('/api/v1/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signature ?? hmac(process.env.RAZORPAY_WEBHOOK_SECRET, body))
    .send(body);
}

let seller;
let customer;
let admin;
let listing;
before(async () => {
  await resetDatabase();
  [seller, customer, admin] = [await newSeller(), await newCustomer(), await loginAdmin()];
});
beforeEach(async () => {
  razorpay.refundMode = 'ok';
  // Earlier tests leave unpaid orders, and a customer may hold only five.
  await pool.query("UPDATE orders SET status = 'EXPIRED' WHERE status = 'PENDING_PAYMENT'");
  listing = await publish(seller);
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

/** Places an order and opens its Razorpay order. */
async function checkout(quantity = 1) {
  const { id } = (await order(customer, listing, quantity)).body.data.order;
  const res = await post(`/orders/${id}/payment`, {}, customer.token);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { id, payment: res.body.data.payment };
}
const verify = (id, razorpayPaymentId, razorpaySignature, token = customer.token) =>
  post(`/orders/${id}/payment/verify`, { razorpayPaymentId, razorpaySignature }, token);
const view = async (id) => (await get(`/orders/${id}`, customer.token)).body.data.order;
async function paidOrder(quantity) {
  const { id, payment } = await checkout(quantity);
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const res = await verify(id, paid.id, sign(payment.razorpayOrderId, paid.id));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { id, razorpayPaymentId: paid.id, razorpayOrderId: payment.razorpayOrderId };
}
const refundOf = async (razorpayPaymentId) =>
  (await pool.query(
    'SELECT r.* FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.razorpay_payment_id = $1',
    [razorpayPaymentId],
  )).rows[0];

test('starting a payment uses the stored total and reuses one Razorpay order', async () => {
  const { id, payment } = await checkout(2);
  assert.equal(payment.amountPaise, 19000);
  assert.equal(razorpay.orders.get(payment.razorpayOrderId).amount, 19000);
  assert.equal(payment.keyId, process.env.RAZORPAY_KEY_ID);
  assert.equal(JSON.stringify(payment).includes(process.env.RAZORPAY_KEY_SECRET), false);

  const again = await post(`/orders/${id}/payment`, {}, customer.token);
  assert.equal(again.body.data.payment.razorpayOrderId, payment.razorpayOrderId);
  const stranger = await newCustomer();
  assert.equal((await post(`/orders/${id}/payment`, {}, stranger.token)).status, 404);

  await pool.query('UPDATE orders SET reserved_until = now() WHERE id = $1', [id]);
  assert.equal(code(await post(`/orders/${id}/payment`, {}, customer.token)), 'ORDER_NOT_PAYABLE');
});

test('only a correctly signed payment marks an order as paid', async () => {
  const { id, payment } = await checkout();
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const good = sign(payment.razorpayOrderId, paid.id);

  assert.equal(code(await verify(id, paid.id, 'ab'.repeat(32))), 'INVALID_PAYMENT_SIGNATURE');
  assert.equal(code(await verify(id, 'pay_other', good)), 'INVALID_PAYMENT_SIGNATURE');
  assert.equal((await view(id)).status, 'PENDING_PAYMENT');

  const res = await verify(id, paid.id, good);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.order.status, 'PAID');
  assert.ok(res.body.data.order.paidAt);
  assert.deepEqual((await view(id)).timeline.map((entry) => entry.status), ['PENDING_PAYMENT', 'PAID']);
});

test('the browser and repeated webhooks together count a payment once', async () => {
  const { id, payment } = await checkout();
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const results = await Promise.all([
    verify(id, paid.id, sign(payment.razorpayOrderId, paid.id)),
    webhook('payment.captured', { payment: paid }),
    webhook('order.paid', { payment: paid }),
    webhook('payment.captured', { payment: paid }),
  ]);
  assert.deepEqual(results.map((res) => res.status), [200, 200, 200, 200]);
  assert.equal((await view(id)).timeline.length, 2);
  const { rows } = await pool.query('SELECT status FROM payments WHERE order_id = $1', [id]);
  assert.deepEqual(rows, [{ status: 'CAPTURED' }]);
  assert.equal(await refundOf(paid.id), undefined);
});

test('webhooks with a wrong signature or for other websites change nothing', async () => {
  const { id, payment } = await checkout();
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  assert.equal((await webhook('payment.captured', { payment: paid }, 'ff')).status, 400);
  assert.equal((await view(id)).status, 'PENDING_PAYMENT');

  const before = razorpay.calls.length;
  const foreign = { id: 'pay_x', order_id: 'order_x', amount: 5, currency: 'INR', status: 'captured' };
  assert.equal((await webhook('payment.captured', { payment: foreign })).status, 200);
  assert.equal(razorpay.calls.length, before);
});

test('an authorized payment is captured, and a failed one is kept in history', async () => {
  const { id, payment } = await checkout();
  const failed = razorpay.addPayment(payment.razorpayOrderId, { status: 'failed', error_description: 'Declined' });
  assert.equal((await webhook('payment.failed', { payment: failed })).status, 200);
  assert.equal(code(await verify(id, failed.id, sign(payment.razorpayOrderId, failed.id))), 'PAYMENT_NOT_COMPLETE');
  assert.equal((await view(id)).status, 'PENDING_PAYMENT');

  const held = razorpay.addPayment(payment.razorpayOrderId, { status: 'authorized' });
  await webhook('payment.authorized', { payment: held });
  assert.equal(razorpay.payments.get(held.id).status, 'captured');
  assert.equal((await view(id)).status, 'PAID');
  const { rows } = await pool.query('SELECT status FROM payments WHERE order_id = $1 ORDER BY status', [id]);
  assert.deepEqual(rows.map((row) => row.status), ['CAPTURED', 'FAILED']);
});

test('late, double and wrong-amount payments are refunded', async () => {
  const late = await checkout();
  await post(`/orders/${late.id}/cancel`, {}, customer.token);
  const latePaid = razorpay.addPayment(late.payment.razorpayOrderId);
  await webhook('payment.captured', { payment: latePaid });
  assert.equal((await view(late.id)).status, 'CANCELLED');
  assert.equal((await refundOf(latePaid.id)).amount_paise, 11000);

  const twice = await paidOrder();
  const second = razorpay.addPayment(twice.razorpayOrderId);
  await webhook('payment.captured', { payment: second });
  assert.equal((await view(twice.id)).status, 'PAID');
  assert.equal(await refundOf(twice.razorpayPaymentId), undefined);
  assert.match((await refundOf(second.id)).reason, /twice/);

  const wrong = await checkout();
  const little = razorpay.addPayment(wrong.payment.razorpayOrderId, { amount: 100 });
  await webhook('payment.captured', { payment: little });
  assert.equal((await view(wrong.id)).status, 'PENDING_PAYMENT');
  assert.equal((await refundOf(little.id)).amount_paise, 100);
});

test('an order with an open payment gets five extra minutes before it expires', async () => {
  const { id } = await checkout();
  await pool.query("UPDATE orders SET reserved_until = now() - interval '4 minutes' WHERE id = $1", [id]);
  assert.equal(await expireUnpaidOrders(), 0);
  await pool.query("UPDATE orders SET reserved_until = now() - interval '6 minutes' WHERE id = $1", [id]);
  assert.equal(await expireUnpaidOrders(), 1);
});

test('a payment nobody told us about is found before the order expires', async () => {
  const { id, payment } = await checkout(2);
  // The customer paid, but the browser closed and no webhook came.
  razorpay.addPayment(payment.razorpayOrderId, { status: 'authorized' });
  await pool.query("UPDATE orders SET reserved_until = now() - interval '6 minutes' WHERE id = $1", [id]);
  assert.equal(await expireUnpaidOrders(), 0);
  assert.equal((await view(id)).status, 'PAID');
  assert.equal(await stock(listing), 8);
});

test('while Razorpay cannot be asked, an unpaid order waits, for at most an hour', async () => {
  const { id } = await checkout();
  razorpay.down = true;
  try {
    await pool.query("UPDATE orders SET reserved_until = now() - interval '6 minutes' WHERE id = $1", [id]);
    assert.equal(await expireUnpaidOrders(), 0);
    assert.equal((await view(id)).status, 'PENDING_PAYMENT');
    await pool.query("UPDATE orders SET reserved_until = now() - interval '61 minutes' WHERE id = $1", [id]);
    assert.equal(await expireUnpaidOrders(), 1);
    assert.equal((await view(id)).status, 'EXPIRED');
  } finally {
    razorpay.down = false;
  }
});

test('admin cancels a paid order: money goes back, and stock returns if cooking had not begun', async () => {
  const cancel = (id, token = admin.token) =>
    post(`/admin/orders/${id}/cancel`, { reason: 'Seller is unwell' }, token);
  const first = await paidOrder(3);
  assert.equal(await stock(listing), 7);
  assert.equal((await cancel(first.id, seller.token)).status, 403);
  const results = await Promise.all([cancel(first.id), cancel(first.id)]);
  assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
  assert.equal(await stock(listing), 10);

  let seen = await view(first.id);
  assert.equal(seen.status, 'CANCELLED');
  assert.equal(seen.cancelReason, 'Seller is unwell');
  assert.deepEqual(seen.refund, { status: 'PENDING', amountPaise: 27000 });

  const remote = [...razorpay.refunds.values()].filter((r) => r.payment_id === first.razorpayPaymentId);
  assert.equal(remote.length, 1);
  remote[0].status = 'processed';
  await webhook('refund.processed', { refund: remote[0] });
  seen = await view(first.id);
  assert.equal(seen.refund.status, 'PROCESSED');

  const cooking = await paidOrder(2);
  await pool.query("UPDATE orders SET status = 'PREPARING' WHERE id = $1", [cooking.id]);
  assert.equal((await cancel(cooking.id)).status, 200);
  assert.equal(await stock(listing), 8);

  const gone = await paidOrder();
  await pool.query("UPDATE orders SET status = 'DELIVERED' WHERE id = $1", [gone.id]);
  assert.equal(code(await cancel(gone.id)), 'INVALID_STATUS_CHANGE');
  assert.equal(await refundOf(gone.razorpayPaymentId), undefined);
});

test('a refund that fails is retried without ever being sent twice', async () => {
  const { id, razorpayPaymentId } = await paidOrder();
  const sent = () => [...razorpay.refunds.values()].filter((r) => r.payment_id === razorpayPaymentId);
  const makeDue = () => pool.query('UPDATE refunds SET next_check_at = now()');

  razorpay.refundMode = 'reject';
  assert.equal((await post(`/admin/orders/${id}/cancel`, { reason: 'Out of gas' }, admin.token)).status, 200);
  let refund = await refundOf(razorpayPaymentId);
  assert.deepEqual([refund.status, refund.attempts], ['QUEUED', 1]);
  assert.match(refund.last_error, /balance/);
  assert.ok(refund.next_check_at > new Date());

  razorpay.refundMode = 'lose';
  await makeDue();
  await processDueRefunds();
  assert.equal((await refundOf(razorpayPaymentId)).status, 'QUEUED');
  razorpay.refundMode = 'ok';
  await makeDue();
  await processDueRefunds();
  assert.equal((await refundOf(razorpayPaymentId)).status, 'PENDING');
  assert.equal(sent().length, 1);

  sent()[0].status = 'failed';
  await makeDue();
  await processDueRefunds();
  refund = await refundOf(razorpayPaymentId);
  assert.equal(refund.status, 'FAILED');
  const listed = await get('/admin/refunds?status=FAILED', admin.token);
  assert.equal(listed.body.data.refunds[0].id, refund.id);
  const retried = await post(`/admin/refunds/${refund.id}/retry`, {}, admin.token);
  assert.equal(retried.body.data.refund.status, 'PENDING');
  assert.deepEqual(sent().map((r) => r.status), ['failed', 'pending']);
  assert.equal(code(await post(`/admin/refunds/${refund.id}/retry`, {}, admin.token)), 'REFUND_NOT_RETRYABLE');
});
