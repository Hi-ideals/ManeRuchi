import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { PASSWORD, app, loginAdmin, pool, post, request, resetDatabase, sentEmails } = await import('./helpers.js');
const { DELIVERY_CHARGE, code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const { paidOrder } = await import('./delivery-factories.js');
const { processDueEmails, setMailSender } = await import('../src/modules/email/mailer.js');

let admin;
let seller;
let food;
before(async () => {
  await resetDatabase();
  await pool.query(`UPDATE platform_settings SET delivery_charge_paise = ${DELIVERY_CHARGE},
    reservation_minutes = 15, same_pin_area_only = TRUE, commission_bps = 1000`);
  [admin, seller] = [await loginAdmin(), await newSeller()];
  await pool.query("UPDATE users SET full_name = 'Asha Rao' WHERE id = $1", [seller.id]);
  // Typed by a person, so it must never reach the email as HTML.
  food = await publish(seller, { title: 'Holige <b>& more</b>', quantity: 50, offersPickup: true });
});
after(async () => {
  razorpay.stop();
  await pool.end();
});
beforeEach(() => { sentEmails.length = 0; });

const emailOf = async (user) => (await pool.query('SELECT email FROM users WHERE id = $1', [user.id])).rows[0].email;
// Emails go out after the change is saved, without holding up the request.
async function waitFor(count) {
  for (let i = 0; i < 100 && sentEmails.length < count; i += 1) await new Promise((r) => { setTimeout(r, 20); });
  await new Promise((r) => { setTimeout(r, 50); });
  assert.equal(sentEmails.length, count, sentEmails.map((e) => e.subject).join(' | '));
}
const to = async (user) => {
  const address = await emailOf(user);
  return sentEmails.find((email) => email.to === address);
};

test('a paid order emails the customer a receipt and the seller the new order', async () => {
  const customer = await newCustomer();
  await pool.query("UPDATE users SET full_name = 'Ravi Kumar' WHERE id = $1", [customer.id]);
  const id = await paidOrder(razorpay, customer, food, 2);
  await waitFor(2);
  const { rows } = await pool.query('SELECT order_number, total_paise FROM orders WHERE id = $1', [id]);
  const number = `MR${rows[0].order_number}`;

  const receipt = await to(customer);
  assert.match(receipt.subject, new RegExp(`^Order ${number} confirmed`));
  assert.match(receipt.text, /Hi Ravi/);
  assert.match(receipt.text, /Total paid: ₹/);
  // The time the seller chose is on the receipt and on the order.
  assert.match(receipt.text, /Delivery on: \w{3}, \d+ \w{3}, 1:00 PM/);
  assert.equal((await pool.query('SELECT delivery_time FROM orders WHERE id = $1', [id])).rows[0].delivery_time, '13:00:00');
  assert.match(receipt.text, new RegExp(`/orders/${id}`));
  assert.ok(receipt.text.includes('Holige <b>& more</b> × 2'), 'plain text keeps the name as typed');
  assert.ok(receipt.html.includes('Holige &lt;b&gt;&amp; more&lt;/b&gt; × 2'), 'HTML escapes it');
  assert.ok(!receipt.html.includes('<b>&'), 'no HTML from the dish name');

  const forSeller = await to(seller);
  assert.match(forSeller.subject, new RegExp(`^New order ${number}`));
  assert.match(forSeller.text, /Customer: Ravi\n/, 'only the first name');
  assert.ok(!forSeller.text.includes('Kumar'));
  assert.ok(!forSeller.text.includes('Deliver to'), 'the seller does not get the address');
  assert.match(forSeller.text, new RegExp(`/seller/orders/${id}`));

  const { rows: kept } = await pool.query("SELECT kind, status FROM emails WHERE order_id = $1 ORDER BY kind", [id]);
  assert.deepEqual(kept.map((e) => e.status), ['SENT', 'SENT']);
});

test('a pickup receipt has the kitchen address and the pickup code', async () => {
  const customer = await newCustomer();
  const { id } = (await post('/orders', {
    listingId: food.id, quantity: 1, fulfilment: 'PICKUP', expectedTotalPaise: food.pricePaise,
  }, customer.token).set('Idempotency-Key', randomUUID())).body.data.order;
  const { payment } = (await post(`/orders/${id}/payment`, {}, customer.token)).body.data;
  const paid = razorpay.addPayment(payment.razorpayOrderId);
  const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${payment.razorpayOrderId}|${paid.id}`).digest('hex');
  await post(`/orders/${id}/payment/verify`, { razorpayPaymentId: paid.id, razorpaySignature: signature }, customer.token);
  await waitFor(2);
  const { rows } = await pool.query('SELECT pickup_code FROM orders WHERE id = $1', [id]);
  const receipt = await to(customer);
  assert.match(receipt.text, new RegExp(`Pickup code: ${rows[0].pickup_code}`));
  assert.match(receipt.text, /Pick up at: Asha Kitchen, 12, 3rd Cross, Jayanagar/);
  assert.ok(!receipt.text.includes('Delivery charge'));
});

test('a cancelled paid order tells both about it, with the refund; an unpaid one sends nothing', async () => {
  const customer = await newCustomer();
  const id = await paidOrder(razorpay, customer, food);
  await waitFor(2);
  sentEmails.length = 0;
  const res = await request(app).post(`/api/v1/admin/orders/${id}/cancel`)
    .set('Authorization', `Bearer ${admin.token}`).send({ reason: 'The kitchen is closed that day' });
  assert.equal(res.status, 200);
  await waitFor(2);
  const { rows } = await pool.query('SELECT total_paise FROM orders WHERE id = $1', [id]);
  const rupees = `₹${rows[0].total_paise / 100}`;
  const told = await to(customer);
  assert.ok(told.subject.includes(`your ${rupees} is being refunded`), told.subject);
  assert.match(told.text, /Reason: The kitchen is closed that day/);
  assert.match(told.text, /5 to 7 working days/);
  const cook = await to(seller);
  assert.match(cook.subject, /cancelled: do not cook/);

  sentEmails.length = 0;
  const { id: unpaid } = (await order(customer, food)).body.data.order;
  await request(app).post(`/api/v1/admin/orders/${unpaid}/cancel`)
    .set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Test' });
  await new Promise((r) => { setTimeout(r, 200); });
  assert.equal(sentEmails.length, 0);
});

test('an email that fails is tried again later, and given up after 5 tries', async () => {
  let failing = true;
  const restore = setMailSender(async (message) => {
    if (failing) throw new Error('SMTP is down');
    sentEmails.push(message);
  });
  const quiet = console.error;
  console.error = () => {};
  try {
    const customer = await newCustomer();
    const id = await paidOrder(razorpay, customer, food);
    await new Promise((r) => { setTimeout(r, 300); });
    const status = async () => (await pool.query(
      'SELECT status, attempts FROM emails WHERE order_id = $1 ORDER BY kind, user_id', [id])).rows;
    assert.deepEqual((await status()).map((e) => [e.status, e.attempts]), [['QUEUED', 1], ['QUEUED', 1]]);

    // Not due yet: the next try waits.
    await processDueEmails();
    assert.deepEqual((await status()).map((e) => e.attempts), [1, 1]);

    failing = false;
    await pool.query('UPDATE emails SET next_try_at = now() WHERE order_id = $1', [id]);
    await processDueEmails();
    assert.deepEqual((await status()).map((e) => e.status), ['SENT', 'SENT']);
    assert.equal(sentEmails.length, 2);

    failing = true;
    const other = await paidOrder(razorpay, await newCustomer(), food);
    await new Promise((r) => { setTimeout(r, 300); });
    for (let i = 0; i < 6; i += 1) {
      await pool.query('UPDATE emails SET next_try_at = now() WHERE order_id = $1', [other]);
      await processDueEmails();
    }
    const { rows } = await pool.query('SELECT status, attempts FROM emails WHERE order_id = $1', [other]);
    assert.deepEqual(rows.map((e) => [e.status, e.attempts]), [['FAILED', 5], ['FAILED', 5]]);
  } finally {
    console.error = quiet;
    restore();
  }
});

const forgot = (email) => post('/auth/forgot-password', { email });
const reset = (token, password) => post('/auth/reset-password', { token, password });
const tokenIn = (email) => email.text.match(/#token=([\w-]+)/)[1];

test('forgot password: the link sets a new password once, and logs out everywhere', async () => {
  const customer = await newCustomer();
  const email = await emailOf(customer);

  assert.equal((await forgot('nobody@example.com')).status, 204, 'same answer for an unknown email');
  assert.equal((await forgot(email.toUpperCase())).status, 204);
  await waitFor(1);
  const [message] = sentEmails;
  assert.equal(message.to, email);
  assert.equal(message.subject, 'Reset your Mane Ruchi password');
  assert.match(message.text, /\/reset-password#token=[\w-]{43}/);
  assert.match(message.text, /30 minutes/);
  const token = tokenIn(message);

  const { rows } = await pool.query('SELECT token_hash FROM password_resets WHERE user_id = $1', [customer.id]);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, token, 'only a hash is kept');

  await forgot(email); // Asked again at once: no second email.
  await new Promise((r) => { setTimeout(r, 100); });
  assert.equal(sentEmails.length, 1);

  assert.equal((await reset(token, 'short')).status, 400);
  assert.equal(code(await reset(token.replace(/./, (c) => (c === 'A' ? 'B' : 'A')), 'NewPassword1')), 'RESET_LINK_INVALID');
  assert.equal((await reset(token, 'NewPassword1')).status, 204);
  assert.equal(code(await reset(token, 'Another123')), 'RESET_LINK_INVALID', 'works once');

  assert.equal((await post('/auth/login', { email, password: PASSWORD })).status, 401, 'old password gone');
  assert.equal((await post('/auth/login', { email, password: 'NewPassword1' })).status, 200);
  const { rows: sessions } = await pool.query(
    'SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL', [customer.id]);
  assert.equal(sessions[0].n, 1, 'only the new login');
});

test('a reset link expires, and blocked accounts get none', async () => {
  const customer = await newCustomer();
  await forgot(await emailOf(customer));
  await waitFor(1);
  await pool.query("UPDATE password_resets SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [customer.id]);
  assert.equal(code(await reset(tokenIn(sentEmails[0]), 'NewPassword1')), 'RESET_LINK_INVALID');

  sentEmails.length = 0;
  const blocked = await newCustomer();
  await pool.query("UPDATE users SET status = 'BLOCKED' WHERE id = $1", [blocked.id]);
  assert.equal((await forgot(await emailOf(blocked))).status, 204);
  await new Promise((r) => { setTimeout(r, 150); });
  assert.equal(sentEmails.length, 0);
});
