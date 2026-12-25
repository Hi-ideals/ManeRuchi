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
export const privateDir = mkdtempSync(join(tmpdir(), 'local-food-private-'));
process.env.PRIVATE_UPLOAD_DIR = privateDir;
// Keys of their own, so phone alerts are on in tests. Nothing is really sent: see push.test.js.
const { default: webpush } = await import('web-push');
const vapid = webpush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
process.env.VAPID_SUBJECT = 'mailto:test@example.com';
process.on('exit', () => {
  rmSync(uploadDir, { recursive: true, force: true });
  rmSync(privateDir, { recursive: true, force: true });
});

const { default: request } = await import('supertest');
const { pool } = await import('../src/config/db.js');
const { runMigrations } = await import('../src/config/migrator.js');
const { createApp } = await import('../src/app.js');
const { createAccount } = await import('../src/modules/auth/auth.service.js');
const { setPushSender } = await import('../src/modules/notifications/push.service.js');
// Never the real push services. push.test.js puts in a sender that records instead.
setPushSender(async () => { throw new Error('Tests never send real phone alerts.'); });
const { setMailSender } = await import('../src/modules/email/mailer.js');
/** Every email the app sent during this test file, newest last. Nothing reaches a mail server. */
export const sentEmails = [];
setMailSender(async (message) => { sentEmails.push(message); });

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

/**
 * A delivery partner whose approval form is already sent, ready for an admin's answer. The form is
 * filled straight in the database, which keeps tests fast; tests/partner-application.test.js
 * goes through the real form and documents. `{ sent: false }` leaves the form unsent.
 */
export async function registerPartner({ vehicleType = 'SCOOTER', vehicleNumber = 'KA01AB1234', pincode = '560001', sent = true, ...extra } = {}) {
  const input = person(extra);
  const res = await post('/auth/delivery/register', input);
  const id = res.body.data.user.id;
  if (sent) {
    await pool.query(
      `UPDATE delivery_partners SET vehicle_type = $2, vehicle_number = $3, pincode = $4, address = '12, Main Road, Bengaluru',
         date_of_birth = '1995-05-05', licence_number = 'KA0120190001234', aadhaar_last4 = '1234', submitted_at = now()
       WHERE user_id = $1`,
      [id, vehicleType, vehicleType === 'BICYCLE' ? null : vehicleNumber, pincode],
    );
  }
  return { input: { ...input, vehicleType, vehicleNumber, pincode }, res, token: res.body.data.accessToken, id };
}

export async function loginAdmin() {
  const input = person();
  await createAccount(pool, input, 'ADMIN');
  const res = await post('/auth/login', { email: input.email, password: PASSWORD });
  return { input, token: res.body.data.accessToken, id: res.body.data.user.id };
}

/**
 * Marks a user's seller form as approved, straight in the database, so tests can open kitchens.
 * tests/seller-application.test.js goes through the real form and photos.
 */
export const approveSeller = (userId) =>
  pool.query(
    `INSERT INTO seller_applications (user_id, address, date_of_birth, aadhaar_last4, approval_status, submitted_at)
     VALUES ($1, '12, Main Road, Bengaluru', '1990-01-01', '1234', 'APPROVED', now())
     ON CONFLICT (user_id) DO UPDATE SET approval_status = 'APPROVED', submitted_at = now()`,
    [userId],
  );
