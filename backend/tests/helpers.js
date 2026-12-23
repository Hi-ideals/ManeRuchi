import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Must run before any application module is imported, because those read the environment.
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const testDatabase = process.env.TEST_DB_NAME;
if (!testDatabase?.endsWith('_test')) {
  throw new Error('Set TEST_DB_NAME to a name ending in _test. Tests wipe that database.');
}
process.env.NODE_ENV = 'test';
process.env.DB_NAME = testDatabase;
process.env.JWT_ACCESS_SECRET = 'test-only-secret-that-is-long-enough-123';
process.env.AUTH_RATE_LIMIT = '1000';
// Never the real Razorpay. Tests that need payments start a fake one first.
process.env.RAZORPAY_API_URL = process.env.TEST_RAZORPAY_URL ?? 'http://127.0.0.1:9';
process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
process.env.RAZORPAY_KEY_SECRET = 'fake-key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'fake-webhook-secret';
export const uploadDir = mkdtempSync(join(tmpdir(), 'local-food-test-'));
process.env.UPLOAD_DIR = uploadDir;
process.on('exit', () => rmSync(uploadDir, { recursive: true, force: true }));

const { default: request } = await import('supertest');
const { pool } = await import('../src/config/db.js');
const { runMigrations } = await import('../src/config/migrator.js');
const { createApp } = await import('../src/app.js');
const { createAccount } = await import('../src/modules/auth/auth.service.js');

export { createApp, pool, request };
export const app = createApp();
export const PASSWORD = 'Testing123';

let sequence = 0;
export function person(extra = {}) {
  sequence += 1;
  return {
    fullName: `Person ${sequence}`,
    email: `person${sequence}@example.com`,
    phone: String(9000000000 + sequence),
    password: PASSWORD,
    ...extra,
  };
}

export async function resetDatabase() {
  await runMigrations();
  await pool.query('TRUNCATE users CASCADE');
}

export const post = (path, body, token) => send('post', path, body, token);
export const patch = (path, body, token) => send('patch', path, body, token);
export const put = (path, body, token) => send('put', path, body, token);
export const del = (path, token) => send('delete', path, undefined, token);
export const get = (path, token) => send('get', path, undefined, token);

function send(method, path, body, token) {
  const req = request(app)[method](`/api/v1${path}`);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
}

export const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];
export const refreshWith = (cookie) => post('/auth/refresh').set('Cookie', cookie);

export async function registerUser() {
  const input = person();
  const res = await post('/auth/register', input);
  return { input, res, token: res.body.data.accessToken, id: res.body.data.user.id };
}

export async function registerPartner(extra) {
  const input = person({
    vehicleType: 'SCOOTER', vehicleNumber: 'KA 01 AB 1234', pincode: '560001', ...extra,
  });
  const res = await post('/auth/delivery/register', input);
  return { input, res, token: res.body.data.accessToken, id: res.body.data.user.id };
}

export async function loginAdmin() {
  const input = person();
  await createAccount(pool, input, 'ADMIN');
  const res = await post('/auth/admin/login', { email: input.email, password: PASSWORD });
  return { input, token: res.body.data.accessToken, id: res.body.data.user.id };
}
