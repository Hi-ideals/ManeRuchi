import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const { get, loginAdmin, pool, registerPartner, registerUser, resetDatabase } = await import('./helpers.js');
const { newCustomer, newSeller, publish } = await import('./factories.js');
const shared = await import('./delivery-factories.js');
const { indiaDate } = await import('../src/utils/dates.js');

let admin;
before(async () => {
  await resetDatabase();
  admin = await loginAdmin();
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

const earn = (orderId, userId, kind, gross, commission, extra = '') =>
  pool.query(
    `INSERT INTO earnings (order_id, user_id, kind, gross_paise, commission_paise${extra ? ', created_at' : ''})
     VALUES ($1, $2, $3, $4, $5${extra ? `, ${extra}` : ''}) RETURNING id`,
    [orderId, userId, kind, gross, commission],
  );

test('only admins see the earnings', async () => {
  const customer = await registerUser();
  assert.equal((await get('/admin/earnings', customer.token)).status, 403);
  assert.equal((await get('/admin/earnings?from=2026-01-01', admin.token)).status, 400, 'both dates or none');
});

test('commission, seller and partner earnings, paid and still to pay, add up', async () => {
  const [seller, customer] = [await newSeller(), await newCustomer()];
  const partner = await registerPartner();
  const food = await publish(seller, { quantity: 50 });
  const [first, second, old] = [
    await shared.paidOrder(razorpay, customer, food),
    await shared.paidOrder(razorpay, customer, food),
    await shared.paidOrder(razorpay, customer, food),
  ];
  await earn(first, seller.id, 'SELLER', 10000, 1000);
  await earn(first, partner.id, 'DELIVERY', 3000, 0);
  const paidSeller = (await earn(second, seller.id, 'SELLER', 20000, 2000)).rows[0].id;
  await pool.query('UPDATE earnings SET deduction_paise = 500 WHERE id = $1', [paidSeller]);
  await earn(old, seller.id, 'SELLER', 5000, 500, "now() - interval '40 days'");

  const { rows: [payout] } = await pool.query(
    `INSERT INTO payouts (user_id, amount_paise, method, reference, paid_to, paid_by)
     VALUES ($1, 17500, 'UPI', 'UTR123456', '{"upiId": "asha@upi"}', $2) RETURNING id`,
    [seller.id, admin.id],
  );
  await pool.query('UPDATE earnings SET payout_id = $2 WHERE id = $1', [paidSeller, payout.id]);

  const today = indiaDate();
  const { summary, sellers, partners } = (await get(`/admin/earnings?from=${today}&to=${today}`, admin.token)).body.data;
  assert.equal(summary.orders, 2);
  assert.equal(summary.foodSalesPaise, 30000);
  assert.equal(summary.deliveryChargesPaise, 3000);
  assert.equal(summary.collectedPaise, 33000);
  assert.equal(summary.commissionPaise, 3000);
  assert.equal(summary.deductionsPaise, 500);
  assert.equal(summary.sellersEarnedPaise, 26500);
  assert.equal(summary.sellersPaidPaise, 17500);
  assert.equal(summary.sellersDuePaise, 9000);
  assert.deepEqual([summary.partnersEarnedPaise, summary.partnersPaidPaise, summary.partnersDuePaise], [3000, 0, 3000]);
  // Every rupee is someone's: commission + sellers + partners + held back = collected.
  assert.equal(summary.commissionPaise + summary.sellersEarnedPaise + summary.partnersEarnedPaise + summary.deductionsPaise, summary.collectedPaise);

  assert.deepEqual(sellers.map((row) => [row.kitchenName, row.orders, row.earnedPaise, row.paidPaise, row.duePaise]),
    [['Asha Kitchen', 2, 26500, 17500, 9000]]);
  assert.deepEqual(partners.map((row) => [row.id, row.deliveries, row.earnedPaise, row.duePaise]), [[partner.id, 1, 3000, 3000]]);

  const allTime = (await get('/admin/earnings', admin.token)).body.data.summary;
  assert.equal(allTime.orders, 3, 'all time also counts the order from 40 days ago');
  assert.equal(allTime.commissionPaise, 3500);
});
