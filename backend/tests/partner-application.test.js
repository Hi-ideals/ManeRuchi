import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import {
  app, get, loginAdmin, patch, person, pool, post, privateDir, put, registerUser, request, resetDatabase, uploadDir,
} from './helpers.js';

let admin;
before(async () => {
  await resetDatabase();
  admin = await loginAdmin();
});
after(() => pool.end());

const photo = (color) => sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).jpeg().toBuffer();
const signUp = async () => {
  const res = await post('/auth/delivery/register', person());
  return { id: res.body.data.user.id, token: res.body.data.accessToken };
};
const upload = async (partner, kind, buffer) =>
  request(app).put(`/api/v1/delivery/application/documents/${kind}`)
    .set('Authorization', `Bearer ${partner.token}`).attach('image', buffer, 'card.jpg');
const details = (extra = {}) => ({
  address: '4th Cross, Gandhi Nagar, Bidar', dateOfBirth: '1996-08-15', vehicleType: 'SCOOTER',
  vehicleNumber: 'ka 38 ab 1234', licenceNumber: 'KA38 20190001234', aadhaarLast4: '4321', pincode: '585401', ...extra,
});
const statusOf = async (partner) => (await get('/delivery/application', partner.token)).body.data.application.status;
const review = (partner, body) => patch(`/admin/delivery-partners/${partner.id}/review`, body, admin.token);
const goOnline = (partner) => patch('/delivery/availability', { isOnline: true }, partner.token);
const filesIn = (dir) => { try { return readdirSync(dir); } catch { return []; } };

test('a new partner cannot go online or be approved before sending the form', async () => {
  const partner = await signUp();
  assert.equal(await statusOf(partner), 'NOT_SUBMITTED');
  assert.equal((await goOnline(partner)).body.error.code, 'PARTNER_NOT_APPROVED');
  assert.equal((await review(partner, { decision: 'APPROVED' })).body.error.code, 'APPLICATION_NOT_SENT');
  const empty = await post('/delivery/application/submit', {}, partner.token);
  assert.equal(empty.body.error.code, 'APPLICATION_INCOMPLETE');
});

test('the form checks age, vehicle and licence, and keeps only 4 Aadhaar digits', async () => {
  const partner = await signUp();
  const field = async (body) => (await put('/delivery/application', body, partner.token)).body.error?.details?.[0]?.field;
  assert.equal(await field(details({ dateOfBirth: '2015-01-01' })), 'dateOfBirth');
  assert.equal(await field(details({ licenceNumber: undefined })), 'licenceNumber');
  assert.equal(await field(details({ aadhaarLast4: '1234 5678 9012' })), 'aadhaarLast4');
  const saved = (await put('/delivery/application', details(), partner.token)).body.data.application;
  assert.equal(saved.details.vehicleNumber, 'KA38AB1234');
  assert.equal(saved.details.licenceNumber, 'KA3820190001234');
  assert.equal(saved.details.aadhaarLast4, '4321');
  const cyclist = (await put('/delivery/application', details({ vehicleType: 'BICYCLE', vehicleNumber: undefined, licenceNumber: undefined }), partner.token)).body.data.application;
  assert.deepEqual(cyclist.requiredDocuments, ['PHOTO', 'AADHAAR_FRONT']);
  assert.deepEqual(saved.requiredDocuments, ['PHOTO', 'AADHAAR_FRONT', 'LICENCE']);
});

test('documents are private: only the partner and admins can open them', async () => {
  const partner = await signUp();
  assert.equal((await upload(partner, 'AADHAAR_FRONT', Buffer.from('not a picture'))).body.error.code, 'INVALID_IMAGE');
  assert.equal((await upload(partner, 'PASSPORT', await photo('#888'))).status, 400);
  assert.equal((await upload(partner, 'AADHAAR_BACK', await photo('#888'))).status, 400, 'the back is not asked for');
  assert.equal((await upload(partner, 'AADHAAR_FRONT', await photo('#c33'))).status, 200);

  const own = await get('/delivery/application/documents/AADHAAR_FRONT', partner.token);
  assert.equal(own.status, 200);
  assert.equal(own.headers['content-type'], 'image/webp');
  assert.match(own.headers['cache-control'], /no-store/);
  const byAdmin = await get(`/admin/delivery-partners/${partner.id}/documents/AADHAAR_FRONT`, admin.token);
  assert.equal(byAdmin.status, 200);

  const [customer, otherPartner] = [await registerUser(), await signUp()];
  assert.equal((await get(`/admin/delivery-partners/${partner.id}/documents/AADHAAR_FRONT`, customer.token)).status, 403);
  assert.equal((await get(`/admin/delivery-partners/${partner.id}/documents/AADHAAR_FRONT`, otherPartner.token)).status, 403);
  assert.equal((await get('/delivery/application/documents/AADHAAR_FRONT', otherPartner.token)).status, 404);
  assert.equal((await get('/delivery/application/documents/AADHAAR_FRONT')).status, 401);

  // Not in the public folder, and a replaced document leaves no old file behind.
  assert.ok(!filesIn(uploadDir).includes('partner-documents'));
  const stored = () => filesIn(join(privateDir, 'partner-documents')).length;
  const before = stored();
  await upload(partner, 'AADHAAR_FRONT', await photo('#3c3'));
  assert.equal(stored(), before);
});

test('send, not approved, fix, send again, approved, then online', async () => {
  const partner = await signUp();
  await put('/delivery/application', details(), partner.token);
  for (const kind of ['PHOTO', 'AADHAAR_FRONT']) await upload(partner, kind, await photo('#246'));
  const noLicence = await post('/delivery/application/submit', {}, partner.token);
  assert.deepEqual(noLicence.body.error.details, ['LICENCE']);
  await upload(partner, 'LICENCE', await photo('#642'));
  assert.equal((await post('/delivery/application/submit', {}, partner.token)).body.data.application.status, 'PENDING');

  const news = (await get('/notifications', admin.token)).body.data.notifications;
  assert.ok(news.some((item) => item.type === 'PARTNER_APPLIED'));
  assert.equal((await put('/delivery/application', details(), partner.token)).body.error.code, 'APPLICATION_SENT');
  assert.equal((await upload(partner, 'PHOTO', await photo('#111'))).body.error.code, 'APPLICATION_SENT');
  const seen = (await get(`/admin/delivery-partners/${partner.id}/application`, admin.token)).body.data.application;
  assert.equal(seen.details.aadhaarLast4, '4321');
  assert.deepEqual(Object.keys(seen.documents).sort(), ['AADHAAR_FRONT', 'LICENCE', 'PHOTO']);

  assert.equal((await review(partner, { decision: 'REJECTED', reason: 'The licence photo is blurry.' })).status, 200);
  assert.equal(await statusOf(partner), 'REJECTED');
  assert.equal((await goOnline(partner)).status, 403);
  assert.equal((await upload(partner, 'LICENCE', await photo('#999'))).status, 200);
  const again = (await post('/delivery/application/submit', {}, partner.token)).body.data.application;
  assert.deepEqual([again.status, again.rejectionReason], ['PENDING', null]);

  assert.equal((await review(partner, { decision: 'APPROVED' })).status, 200);
  assert.equal((await goOnline(partner)).status, 200);
  assert.equal((await put('/delivery/application', details(), partner.token)).body.error.code, 'ALREADY_APPROVED');
});
