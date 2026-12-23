import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  PASSWORD, get, loginAdmin, pool, post, put, registerPartner, resetDatabase,
} from './helpers.js';
import { code, newCustomer, newSeller, order, publish } from './factories.js';
import { withTransaction } from '../src/config/db.js';
import { recordEarnings } from '../src/modules/payouts/payouts.service.js';

const BANK = { holderName: 'Asha Rao', accountNumber: '1234 5678 9012', ifsc: 'hdfc0001234' };
const saveAccount = (person, body) =>
  put('/payouts/account', { currentPassword: PASSWORD, ...body }, person.token);

let seller;
let partner;
let customer;
let admin;
let listing;
before(async () => {
  await resetDatabase();
  [seller, partner, customer, admin] =
    [await newSeller(), await registerPartner(), await newCustomer(), await loginAdmin()];
  listing = await publish(seller, { quantity: 100 });
});
after(() => pool.end());

/** Phase 5 adds the real delivery step. Until then, finish the order directly. */
async function deliveredOrder(quantity = 1) {
  const { id } = (await order(customer, listing, quantity)).body.data.order;
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      "UPDATE orders SET status = 'DELIVERED', paid_at = now() WHERE id = $1 RETURNING *", [id]);
    await recordEarnings(client, rows[0], partner.id);
  });
  return id;
}
const dueFor = async (person) =>
  (await get('/admin/payouts/due', admin.token)).body.data.due.find((item) => item.userId === person.id);
const payout = (body, token = admin.token) => post('/admin/payouts', body, token);

test('sellers and delivery partners save account details, confirmed by password', async () => {
  assert.equal((await get('/payouts/account', seller.token)).body.data.account, null);
  assert.equal(code(await saveAccount(seller, { ...BANK, currentPassword: 'Wrong1234' })), 'WRONG_PASSWORD');
  const saved = await saveAccount(seller, BANK);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.account.accountNumber, 'XXXX9012');
  assert.equal(saved.body.data.account.ifsc, 'HDFC0001234');

  const upi = await saveAccount(partner, { holderName: 'Kiran', upiId: 'Kiran@okaxis' });
  assert.equal(upi.body.data.account.upiId, 'kiran@okaxis');

  const bad = async (body, field) => {
    const res = await saveAccount(seller, { holderName: 'Asha', ...body });
    assert.equal(res.body.error.details[0].field, field);
  };
  await bad({}, 'upiId');
  await bad({ accountNumber: '123456789012' }, 'ifsc');
  await bad({ ifsc: 'HDFC0001234' }, 'accountNumber');
  await bad({ upiId: 'not-a-upi' }, 'upiId');
  assert.equal((await get('/payouts/account', admin.token)).status, 403);
});

test('a delivered order pays the seller 90% of the food and the partner the full charge', async () => {
  await deliveredOrder(3);
  const mine = (await get('/payouts/earnings', seller.token)).body.data;
  assert.equal(mine.duePaise, 21600);
  assert.equal(mine.paidPaise, 0);
  assert.deepEqual(
    [mine.earnings[0].grossPaise, mine.earnings[0].commissionPaise, mine.earnings[0].netPaise],
    [24000, 2400, 21600],
  );
  const theirs = (await get('/payouts/earnings', partner.token)).body.data;
  assert.deepEqual([theirs.duePaise, theirs.earnings[0].commissionPaise], [3000, 0]);
});

test('the commission is fixed when the order is placed', async () => {
  const placed = (await order(customer, listing)).body.data.order;
  assert.equal(placed.commissionPaise, undefined);
  await pool.query('UPDATE platform_settings SET commission_bps = 2000');
  const later = (await order(customer, listing)).body.data.order;
  await pool.query('UPDATE platform_settings SET commission_bps = 1000');
  await pool.query("UPDATE orders SET status = 'PAID', paid_at = now() WHERE id = ANY($1)", [[placed.id, later.id]]);
  const sees = async (id) => (await get(`/sellers/me/orders/${id}`, seller.token)).body.data.order;
  assert.deepEqual([(await sees(placed.id)).commissionPaise, (await sees(placed.id)).earningPaise], [800, 7200]);
  assert.equal((await sees(later.id)).commissionPaise, 1600);
});

test('admin sees what is due with account details and records a transfer once', async () => {
  const due = await dueFor(seller);
  assert.equal(due.amountPaise, 21600);
  assert.equal(due.kitchenName, 'Asha Kitchen');
  assert.equal(due.account.accountNumber, '123456789012');
  assert.equal((await dueFor(partner)).account.upiId, 'kiran@okaxis');
  assert.equal((await get('/admin/payouts/due', seller.token)).status, 403);

  // Money earned after the admin opened the list must not block recording the transfer.
  await deliveredOrder(1);
  const body = {
    userId: seller.id, earningIds: due.earningIds, amountPaise: 21600, method: 'BANK', reference: 'UTR0001',
  };
  assert.equal(code(await payout({ ...body, amountPaise: 99900 })), 'AMOUNT_MISMATCH');
  assert.equal(code(await payout({ ...body, method: 'UPI' })), 'PAYOUT_METHOD_MISSING');
  assert.equal(code(await payout({ ...body, userId: partner.id, method: 'UPI' })), 'ALREADY_PAID');
  assert.equal((await payout(body, seller.token)).status, 403);

  const results = await Promise.all([payout(body), payout({ ...body, reference: 'UTR0002' })]);
  assert.deepEqual(results.map((res) => res.status).sort(), [201, 409]);
  assert.equal((await dueFor(seller)).amountPaise, 7200);

  const mine = (await get('/payouts/earnings', seller.token)).body.data;
  assert.deepEqual([mine.duePaise, mine.paidPaise], [7200, 21600]);
  const history = (await get('/payouts', seller.token)).body.data;
  assert.equal(history.total, 1);
  assert.equal(history.payouts[0].amountPaise, 21600);
  assert.equal((await get('/payouts', partner.token)).body.data.total, 0);
});

test('a transaction number is used once, and missing details stop a payout', async () => {
  const due = await dueFor(partner);
  const used = (await get('/admin/payouts', admin.token)).body.data.payouts[0];
  assert.equal(used.paidTo.accountNumber, '123456789012');
  const body = {
    userId: partner.id, earningIds: due.earningIds, amountPaise: due.amountPaise, method: 'UPI',
  };
  const repeated = await payout({ ...body, reference: used.reference });
  assert.equal(repeated.status, 409);
  assert.match(repeated.body.error.message, /transaction number/);
  assert.equal((await payout({ ...body, reference: 'UPI0001' })).status, 201);

  await pool.query('DELETE FROM payout_accounts WHERE user_id = $1', [seller.id]);
  const unpaid = await dueFor(seller);
  assert.equal(unpaid.account, null);
  const res = await payout({
    userId: seller.id, earningIds: unpaid.earningIds, amountPaise: unpaid.amountPaise,
    method: 'BANK', reference: 'UTR0003',
  });
  assert.equal(res.status, 404);
});
