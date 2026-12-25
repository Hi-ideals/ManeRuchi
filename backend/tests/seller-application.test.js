import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import {
  app, get, loginAdmin, patch, pool, post, put, registerPartner, registerUser, request, resetDatabase,
} from './helpers.js';

let admin;
before(async () => {
  await resetDatabase();
  admin = await loginAdmin();
});
after(() => pool.end());

const photo = (color) => sharp({ create: { width: 500, height: 400, channels: 3, background: color } }).jpeg().toBuffer();
const upload = async (user, kind, buffer) =>
  request(app).put(`/api/v1/sellers/me/application/documents/${kind}`)
    .set('Authorization', `Bearer ${user.token}`).attach('image', buffer, 'card.jpg');
const details = { address: '7th Cross, Basaveshwar Nagar, Bidar', dateOfBirth: '1988-03-12', aadhaarLast4: '9876' };
const kitchen = { kitchenName: 'Amma Kitchen', pickupAddress: '7th Cross, Basaveshwar Nagar', city: 'Bidar', pincode: '585401' };
const status = async (user) => (await get('/sellers/me', user.token)).body.data.approvalStatus;
const review = (user, body) => patch(`/admin/sellers/${user.id}/review`, body, admin.token);

test('nobody opens a kitchen or sells before the admin approves their seller form', async () => {
  const user = await registerUser();
  assert.equal(await status(user), 'NOT_SUBMITTED');
  assert.equal((await put('/sellers/me', kitchen, user.token)).body.error.code, 'SELLER_NOT_APPROVED');
  for (const path of ['/sellers/me/listings', '/sellers/me/orders', '/sellers/me/overview', '/sellers/me/requests']) {
    assert.equal((await get(path, user.token)).body.error.code, 'SELLER_NOT_APPROVED', path);
  }
  assert.equal((await review(user, { decision: 'APPROVED' })).body.error.code, 'APPLICATION_NOT_SENT');
  assert.equal((await post('/sellers/me/application/submit', {}, user.token)).body.error.code, 'APPLICATION_INCOMPLETE');
});

test('the form checks age and Aadhaar, and the photos stay private', async () => {
  const user = await registerUser();
  const field = async (body) => (await put('/sellers/me/application', body, user.token)).body.error?.details?.[0]?.field;
  assert.equal(await field({ ...details, dateOfBirth: '2015-06-01' }), 'dateOfBirth');
  assert.equal(await field({ ...details, aadhaarLast4: '1234 5678 9012' }), 'aadhaarLast4');
  assert.equal((await put('/sellers/me/application', details, user.token)).status, 200);
  assert.equal((await upload(user, 'AADHAAR_BACK', await photo('#555'))).status, 400, 'only the front is asked for');
  assert.equal((await upload(user, 'AADHAAR_FRONT', Buffer.from('nope'))).body.error.code, 'INVALID_IMAGE');
  assert.equal((await upload(user, 'AADHAAR_FRONT', await photo('#a33'))).status, 200);

  const own = await get('/sellers/me/application/documents/AADHAAR_FRONT', user.token);
  assert.deepEqual([own.status, own.headers['content-type']], [200, 'image/webp']);
  assert.match(own.headers['cache-control'], /no-store/);
  assert.equal((await get(`/admin/sellers/${user.id}/documents/AADHAAR_FRONT`, admin.token)).status, 200);
  const [other, partner] = [await registerUser(), await registerPartner()];
  assert.equal((await get(`/admin/sellers/${user.id}/documents/AADHAAR_FRONT`, other.token)).status, 403);
  assert.equal((await get('/sellers/me/application/documents/AADHAAR_FRONT', other.token)).status, 404);
  assert.equal((await get('/sellers/me/application', partner.token)).status, 403, 'delivery partners do not sell');
});

test('send, refused, fix, send again, approved, then open a kitchen and sell', async () => {
  const user = await registerUser();
  await put('/sellers/me/application', details, user.token);
  await upload(user, 'PHOTO', await photo('#2a6'));
  const noAadhaar = await post('/sellers/me/application/submit', {}, user.token);
  assert.deepEqual(noAadhaar.body.error.details, ['AADHAAR_FRONT']);
  await upload(user, 'AADHAAR_FRONT', await photo('#a33'));
  assert.equal((await post('/sellers/me/application/submit', {}, user.token)).body.data.application.status, 'PENDING');

  const news = (await get('/notifications', admin.token)).body.data.notifications;
  assert.ok(news.some((item) => item.type === 'SELLER_APPLIED'));
  assert.equal((await put('/sellers/me/application', details, user.token)).body.error.code, 'APPLICATION_SENT');
  const waiting = (await get('/admin/users?sellerStatus=PENDING', admin.token)).body.data.users;
  assert.ok(waiting.some((item) => item.id === user.id));
  assert.equal((await get('/admin/dashboard', admin.token)).body.data.attention?.sellersToApprove
    ?? (await get('/admin/dashboard', admin.token)).body.data.sellersToApprove, 1);

  assert.equal((await review(user, { decision: 'REJECTED', reason: 'Your photo is too dark.' })).status, 200);
  assert.equal(await status(user), 'REJECTED');
  assert.equal((await put('/sellers/me', kitchen, user.token)).status, 403);
  await upload(user, 'PHOTO', await photo('#6a2'));
  assert.equal((await post('/sellers/me/application/submit', {}, user.token)).body.data.application.status, 'PENDING');

  assert.equal((await review(user, { decision: 'APPROVED' })).status, 200);
  const mine = (await get('/notifications', user.token)).body.data.notifications;
  assert.ok(mine.some((item) => item.type === 'SELLER_APPROVED'));
  assert.equal(await status(user), 'APPROVED');
  assert.equal((await put('/sellers/me', kitchen, user.token)).status, 200);
  assert.equal((await get('/sellers/me/listings', user.token)).status, 200);
  assert.equal((await put('/sellers/me/application', details, user.token)).body.error.code, 'ALREADY_APPROVED');
});
