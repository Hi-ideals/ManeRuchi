import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import {
  PASSWORD, cookieOf, get, loginAdmin, person, pool, post, refreshWith, registerPartner,
  registerUser, request, resetDatabase,
} from './helpers.js';
import { errorHandler } from '../src/middleware/errors.js';
import { createAuthLimiter } from '../src/middleware/rate-limit.js';
import { deleteExpiredSessions, resetPassword } from '../src/modules/auth/auth.service.js';

before(resetDatabase);
after(() => pool.end());

test('health check reaches the database', async () => {
  assert.equal((await get('/health')).status, 200);
});

test('registration creates a USER, normalises input and hides the password', async () => {
  const input = person({ email: 'MiXed@Example.com', phone: '+91 98765-43210', role: 'ADMIN' });
  const res = await post('/auth/register', input);
  assert.equal(res.status, 201);
  assert.deepEqual(
    { ...res.body.data.user, id: undefined },
    { id: undefined, fullName: input.fullName, email: 'mixed@example.com', phone: '9876543210', role: 'USER' },
  );
  assert.match(res.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  const { rows } = await pool.query("SELECT password_hash FROM users WHERE email = 'mixed@example.com'");
  assert.match(rows[0].password_hash, /^\$2b\$12\$/);
});

test('duplicate email and phone are rejected', async () => {
  const { input } = await registerUser();
  const sameEmail = await post('/auth/register', person({ email: input.email }));
  const samePhone = await post('/auth/register', person({ phone: input.phone }));
  assert.equal(sameEmail.status, 409);
  assert.match(sameEmail.body.error.message, /email/);
  assert.equal(samePhone.status, 409);
  assert.match(samePhone.body.error.message, /phone/);
});

test('invalid input lists every bad field', async () => {
  const res = await post('/auth/register', { fullName: 'A', email: 'x', phone: '123', password: 'short' });
  assert.equal(res.status, 400);
  const fields = new Set(res.body.error.details.map((detail) => detail.field));
  assert.deepEqual(fields, new Set(['fullName', 'email', 'phone', 'password']));
});

test('malformed JSON gives 400 and an unknown path gives 404', async () => {
  const bad = await post('/auth/login').set('Content-Type', 'application/json').send('{oops');
  assert.equal(bad.status, 400);
  assert.equal((await get('/nothing')).status, 404);
});

test('one login serves every kind of account, and says which it is', async () => {
  const [customer, partner, admin] = [await registerUser(), await registerPartner(), await loginAdmin()];
  for (const [who, role] of [[customer, 'USER'], [partner, 'DELIVERY'], [admin, 'ADMIN']]) {
    const res = await post('/auth/login', { email: who.input.email, password: PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, role);
  }
  // The old role logins are gone, so there is one door to watch.
  assert.equal((await post('/auth/admin/login', { email: admin.input.email, password: PASSWORD })).status, 404);
  assert.equal((await post('/auth/delivery/login', { email: partner.input.email, password: PASSWORD })).status, 404);

  const { input } = customer;
  const body = { email: input.email, password: PASSWORD };

  const wrong = await post('/auth/login', { ...body, password: 'Wrong1234' });
  const unknown = await post('/auth/login', { ...body, email: 'nobody@example.com' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('me requires a valid access token', async () => {
  const { token, input } = await registerUser();
  assert.equal((await get('/auth/me', token)).body.data.user.email, input.email);
  assert.equal((await get('/auth/me')).status, 401);
  assert.equal((await get('/auth/me', `${token}x`)).status, 401);
});

test('refresh rotates the token, and reuse of an old token ends the session', async () => {
  const { res } = await registerUser();
  const first = cookieOf(res);
  const rotated = await refreshWith(first);
  assert.equal(rotated.status, 200);
  const second = cookieOf(rotated);

  // Within the grace period reuse fails without ending the session.
  assert.equal((await refreshWith(first)).status, 401);
  const again = await refreshWith(second);
  assert.equal(again.status, 200);

  await pool.query("UPDATE refresh_tokens SET revoked_at = revoked_at - interval '1 minute'");
  assert.equal((await refreshWith(first)).status, 401);
  assert.equal((await refreshWith(cookieOf(again))).status, 401);
});

test('one refresh token used many times at once succeeds only once', async () => {
  const { res } = await registerUser();
  const results = await Promise.all(Array.from({ length: 8 }, () => refreshWith(cookieOf(res))));
  assert.equal(results.filter((result) => result.status === 200).length, 1);
});

test('an expired refresh token is rejected', async () => {
  const { res, id } = await registerUser();
  await pool.query('UPDATE refresh_tokens SET expires_at = now() WHERE user_id = $1', [id]);
  assert.equal((await refreshWith(cookieOf(res))).status, 401);
});

test('logout ends the session', async () => {
  const { res } = await registerUser();
  assert.equal((await post('/auth/logout').set('Cookie', cookieOf(res))).status, 204);
  assert.equal((await refreshWith(cookieOf(res))).status, 401);
});

test('changing the password signs out every older session', async () => {
  const { res, token, input } = await registerUser();
  const newPassword = 'Changed456';
  const wrong = await post('/auth/change-password', { currentPassword: 'Nope1234', newPassword }, token);
  assert.equal(wrong.status, 400);

  const changed = await post('/auth/change-password', { currentPassword: PASSWORD, newPassword }, token);
  assert.equal(changed.status, 200);
  assert.equal((await get('/auth/me', token)).status, 401);
  assert.equal((await refreshWith(cookieOf(res))).status, 401);
  assert.equal((await get('/auth/me', changed.body.data.accessToken)).status, 200);
  assert.equal((await post('/auth/login', { email: input.email, password: PASSWORD })).status, 401);
  assert.equal((await post('/auth/login', { email: input.email, password: newPassword })).status, 200);
});

test('a delivery partner signs up as simply as anyone, and starts with an unsent form', async () => {
  const res = await post('/auth/delivery/register', person());
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'DELIVERY');
  const me = await get('/delivery/me', res.body.data.accessToken);
  assert.equal(me.body.data.partner.applicationStatus, 'NOT_SUBMITTED');
});

test('failed attempts are rate limited, successful ones are not', async () => {
  const limited = express();
  limited.get('/:status', createAuthLimiter(3), (req, res) => res.sendStatus(Number(req.params.status)));
  limited.use(errorHandler);
  const status = async (wanted) => (await request(limited).get(`/${wanted}`)).status;
  for (let sent = 0; sent < 10; sent += 1) assert.equal(await status(200), 200);
  for (let sent = 0; sent < 3; sent += 1) assert.equal(await status(401), 401);
  assert.equal(await status(401), 429);
});

test('a password reset ends old sessions and the new password works', async () => {
  const { input, res, token } = await registerUser();
  assert.equal(await resetPassword('nobody@example.com', 'NewPass123'), null);
  assert.equal((await resetPassword(input.email, 'NewPass123')).email, input.email);
  assert.equal((await get('/auth/me', token)).status, 401);
  assert.equal((await refreshWith(cookieOf(res))).status, 401);
  const login = (password) => post('/auth/login', { email: input.email, password });
  assert.equal((await login(PASSWORD)).status, 401);
  assert.equal((await login('NewPass123')).status, 200);
});

test('only expired sessions are deleted', async () => {
  const [old, current] = [await registerUser(), await registerUser()];
  await pool.query("UPDATE refresh_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = $1", [old.id]);
  assert.ok((await deleteExpiredSessions()) >= 1);
  const { rows } = await pool.query('SELECT user_id FROM refresh_tokens WHERE user_id = ANY($1)', [[old.id, current.id]]);
  assert.deepEqual(rows.map((row) => row.user_id), [current.id]);
});

test('ten wrong passwords lock an account for a while, and a reset unlocks it', async () => {
  const { input } = await registerUser();
  const tryWith = (password) => post('/auth/login', { email: input.email, password });
  // A right password in between starts the count again.
  for (let sent = 0; sent < 9; sent += 1) assert.equal((await tryWith('Wrong1234')).status, 401);
  assert.equal((await tryWith(PASSWORD)).status, 200);
  for (let sent = 0; sent < 10; sent += 1) assert.equal((await tryWith('Wrong1234')).status, 401);
  const locked = await tryWith(PASSWORD);
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED');

  await pool.query("UPDATE users SET locked_until = now() - interval '1 second' WHERE email = $1", [input.email]);
  assert.equal((await tryWith(PASSWORD)).status, 200, 'the lock ends by itself');
  for (let sent = 0; sent < 10; sent += 1) await tryWith('Wrong1234');
  await resetPassword(input.email, 'NewPass123');
  assert.equal((await tryWith('NewPass123')).status, 200, 'a password reset unlocks it');
});
