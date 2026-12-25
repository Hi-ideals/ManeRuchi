import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { startFakeRazorpay } from './fake-razorpay.js';

const razorpay = await startFakeRazorpay();
process.env.TEST_RAZORPAY_URL = razorpay.url;
const {
  PASSWORD, app, del, get, loginAdmin, pool, post, registerUser, request, resetDatabase, uploadDir,
} = await import('./helpers.js');
const { code, newCustomer, newSeller, order, publish } = await import('./factories.js');
const shared = await import('./delivery-factories.js');

let admin;
before(async () => {
  await resetDatabase();
  admin = await loginAdmin();
});
after(async () => {
  razorpay.stop();
  await pool.end();
});

const remove = (person, token = admin.token) => del(`/admin/users/${person.id}`, token);
const login = (person) => post('/auth/login', { email: person.input.email, password: PASSWORD });
const userRow = async (id) => (await pool.query('SELECT * FROM users WHERE id = $1', [id])).rows[0];
const imageFile = async (listingId) => {
  const { rows } = await pool.query('SELECT file_key FROM listing_images WHERE listing_id = $1', [listingId]);
  return join(uploadDir, 'listings', `${rows[0].file_key}.webp`);
};

test('only admins delete, never an admin, and never themselves', async () => {
  const [customer, other] = [await registerUser(), await registerUser()];
  assert.equal((await remove(other, customer.token)).status, 403);
  assert.equal((await remove(admin)).body.error.message, 'You cannot delete your own account.');
  const second = await loginAdmin();
  assert.equal((await remove(second)).status, 403);
  assert.equal((await del('/admin/users/00000000-0000-4000-8000-000000000000', admin.token)).status, 404);
});

test('someone with no history is removed from the database completely, with their files', async () => {
  const seller = await newSeller();
  const food = await publish(seller);
  const photo = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#a52' } }).jpeg().toBuffer();
  await request(app).post(`/api/v1/sellers/me/listings/${food.id}/images`).set('Authorization', `Bearer ${seller.token}`).attach('image', photo, 'a.jpg');
  const file = await imageFile(food.id);
  assert.ok(existsSync(file));

  const res = await remove(seller);
  assert.deepEqual(res.body.data.result, { kind: 'DELETED' });
  assert.equal(await userRow(seller.id), undefined);
  assert.equal((await pool.query('SELECT 1 FROM listings WHERE id = $1', [food.id])).rowCount, 0);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(!existsSync(file), 'the food photo is gone too');
  assert.equal((await get('/auth/me', seller.token)).status, 401, 'logged out at once');
  // The phone and email are free again.
  assert.equal((await post('/auth/register', seller.input)).status, 201);
});

test('someone with history is erased: no personal details left, records kept', async () => {
  const [seller, customer] = [await newSeller(), await newCustomer()];
  const food = await publish(seller, { title: 'Thatte Idli', quantity: 20 });
  const id = await shared.paidOrder(razorpay, customer, food);
  // Delivered and paid out, so nothing is open any more.
  await pool.query("UPDATE orders SET status = 'DELIVERED' WHERE id = $1", [id]);
  await pool.query("UPDATE deliveries SET status = 'CANCELLED' WHERE order_id = $1", [id]);

  const res = await remove(customer);
  assert.deepEqual(res.body.data.result, { kind: 'ERASED' });
  const row = await userRow(customer.id);
  assert.equal(row.full_name, 'Deleted user');
  assert.ok(row.deleted_at && row.status === 'BLOCKED');
  assert.ok(!JSON.stringify(row).includes(customer.input.email) && !JSON.stringify(row).includes(customer.input.phone));
  assert.equal((await pool.query('SELECT 1 FROM addresses WHERE user_id = $1', [customer.id])).rowCount, 0);
  const { rows: [kept] } = await pool.query('SELECT total_paise, delivery_address FROM orders WHERE id = $1', [id]);
  assert.ok(kept.total_paise > 0, 'the order and its money stay');
  assert.equal(kept.delivery_address.recipientName, 'Deleted user');
  assert.equal(kept.delivery_address.line1, 'Removed');
  assert.equal((await login(customer)).status, 401, 'cannot log in any more');
  assert.equal((await remove(customer)).body.error.code, 'ALREADY_DELETED');
  assert.ok((await get(`/admin/users/${customer.id}`, admin.token)).body.data.user.deletedAt);
});

test('nothing is deleted while food is on its way or money is still owed', async () => {
  const [seller, customer] = [await newSeller(), await newCustomer()];
  const food = await publish(seller, { quantity: 20 });
  const id = await shared.paidOrder(razorpay, customer, food);
  assert.equal(code(await remove(customer)), 'USER_HAS_ACTIVE_ORDERS');
  assert.equal(code(await remove(seller)), 'USER_HAS_ACTIVE_ORDERS');

  await pool.query("UPDATE orders SET status = 'DELIVERED' WHERE id = $1", [id]);
  await pool.query("UPDATE deliveries SET status = 'CANCELLED' WHERE order_id = $1", [id]);
  await pool.query(
    `INSERT INTO earnings (order_id, user_id, kind, gross_paise, commission_paise)
     VALUES ($1, $2, 'SELLER', 9000, 900)`,
    [id, seller.id],
  ).catch(async () => {
    await pool.query(
      `INSERT INTO earnings (order_id, user_id, kind, gross_paise, commission_paise, net_paise)
       VALUES ($1, $2, 'SELLER', 9000, 900, 8100)`,
      [id, seller.id],
    );
  });
  const owed = await remove(seller);
  assert.equal(owed.body.error.code, 'USER_IS_OWED_MONEY');
  assert.match(owed.body.error.message, /₹81/);
});

test('unpaid orders are given up and their portions go back on sale', async () => {
  const [seller, customer] = [await newSeller(), await newCustomer()];
  const food = await publish(seller, { quantity: 10 });
  const placed = (await order(customer, food, 3)).body.data.order;
  assert.equal((await remove(customer)).body.data.result.kind, 'ERASED');
  const { rows } = await pool.query('SELECT status FROM orders WHERE id = $1', [placed.id]);
  assert.equal(rows[0].status, 'CANCELLED');
  const { rows: stock } = await pool.query('SELECT quantity_available FROM listings WHERE id = $1', [food.id]);
  assert.equal(stock[0].quantity_available, 10);
});
