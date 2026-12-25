import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  PASSWORD, cookieOf, get, loginAdmin, patch, pool, post, refreshWith, registerPartner,
  registerUser, resetDatabase,
} from './helpers.js';

let admin;
before(async () => {
  await resetDatabase();
  admin = await loginAdmin();
});
after(() => pool.end());

const review = (id, body, token = admin.token) =>
  patch(`/admin/delivery-partners/${id}/review`, body, token);

test('each area is closed to the other roles', async () => {
  const user = await registerUser();
  const partner = await registerPartner();
  assert.equal((await get('/admin/delivery-partners')).status, 401);
  assert.equal((await get('/admin/delivery-partners', user.token)).status, 403);
  assert.equal((await get('/admin/delivery-partners', partner.token)).status, 403);
  assert.equal((await review(partner.id, { decision: 'APPROVED' }, partner.token)).status, 403);
  assert.equal((await get('/delivery/me', user.token)).status, 403);
  assert.equal((await get('/delivery/me', admin.token)).status, 403);
});

test('a partner can go online only after approval', async () => {
  const partner = await registerPartner();
  const goOnline = () => patch('/delivery/availability', { isOnline: true }, partner.token);

  const early = await goOnline();
  assert.equal(early.status, 403);
  assert.equal(early.body.error.code, 'PARTNER_NOT_APPROVED');

  assert.equal((await review(partner.id, { decision: 'REJECTED' })).status, 400);
  assert.equal((await review(partner.id, { decision: 'REJECTED', reason: 'Unclear details' })).status, 200);
  assert.equal((await get('/delivery/me', partner.token)).body.data.partner.rejectionReason, 'Unclear details');
  assert.equal((await goOnline()).status, 403);

  // A form that was not approved must be fixed and sent again before an answer can change.
  assert.equal((await review(partner.id, { decision: 'APPROVED' })).body.error.code, 'ALREADY_REVIEWED');
  await pool.query("UPDATE delivery_partners SET approval_status = 'PENDING', submitted_at = now() WHERE user_id = $1", [partner.id]);
  assert.equal((await review(partner.id, { decision: 'APPROVED' })).status, 200);
  const online = await goOnline();
  assert.equal(online.status, 200);
  assert.equal(online.body.data.partner.isOnline, true);
  assert.equal(online.body.data.partner.rejectionReason, null);
  assert.equal((await review(partner.id, { decision: 'APPROVED' })).status, 409);
});

test('admin lists partners by status with paging', async () => {
  const partner = await registerPartner();
  const res = await get('/admin/delivery-partners?status=PENDING&pageSize=1', admin.token);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.partners.length, 1);
  assert.equal(res.body.data.partners[0].id, partner.id);
  assert.equal(res.body.data.partners[0].password_hash, undefined);
  assert.ok(res.body.data.total >= 1);
  assert.equal((await get('/admin/delivery-partners?status=WRONG', admin.token)).status, 400);
});

test('blocking takes effect at once and unblocking restores login', async () => {
  const partner = await registerPartner();
  await review(partner.id, { decision: 'APPROVED' });
  await patch('/delivery/availability', { isOnline: true }, partner.token);
  const login = () => post('/auth/login', { email: partner.input.email, password: PASSWORD });

  assert.equal((await patch(`/admin/users/${partner.id}/status`, { status: 'BLOCKED' }, admin.token)).status, 200);
  assert.equal((await get('/delivery/me', partner.token)).status, 401);
  assert.equal((await refreshWith(cookieOf(partner.res))).status, 401);
  assert.equal((await login()).body.error.code, 'ACCOUNT_BLOCKED');

  await patch(`/admin/users/${partner.id}/status`, { status: 'ACTIVE' }, admin.token);
  const back = await login();
  assert.equal(back.status, 200);
  const me = await get('/delivery/me', back.body.data.accessToken);
  assert.equal(me.body.data.partner.isOnline, false);
});

test('admins cannot be blocked, and unknown or invalid ids are handled', async () => {
  const block = (id) => patch(`/admin/users/${id}/status`, { status: 'BLOCKED' }, admin.token);
  assert.equal((await block(admin.id)).status, 403);
  assert.equal((await block('00000000-0000-4000-8000-000000000000')).status, 404);
  assert.equal((await block('abc')).status, 400);
  assert.equal((await review(admin.id, { decision: 'APPROVED' })).status, 404);
});
