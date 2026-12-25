import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { afterCommit, pool, query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { disconnectUser } from '../../realtime.js';
import { AppError, forbidden, unauthorized } from '../../utils/errors.js';
import { createRefreshToken, hashRefreshToken, signAccessToken } from './tokens.js';

const BCRYPT_ROUNDS = 12;
// Two browser tabs may refresh together. Within this window a reused token is not seen as theft.
const REUSE_GRACE_MS = 10_000;
// Compared when the email is unknown, so response time does not reveal which emails exist.
const dummyHash = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

const toPublicUser = (row) => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  role: row.role,
});

async function issueSession(db, user, familyId = randomUUID()) {
  const refreshToken = createRefreshToken();
  await db.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [user.id, familyId, hashRefreshToken(refreshToken), env.REFRESH_TOKEN_DAYS * 86_400],
  );
  return { user: toPublicUser(user), accessToken: signAccessToken(user), refreshToken };
}

export async function createAccount(db, input, role) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const { rows } = await db.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [input.fullName, input.email, input.phone, passwordHash, role],
  );
  return rows[0];
}

export const registerUser = (input) =>
  withTransaction(async (client) => issueSession(client, await createAccount(client, input, 'USER')));

export const registerDeliveryPartner = (input) =>
  withTransaction(async (client) => {
    const user = await createAccount(client, input, 'DELIVERY');
    // Admins hear about it once the approval form is sent, not now.
    await client.query('INSERT INTO delivery_partners (user_id) VALUES ($1)', [user.id]);
    return issueSession(client, user);
  });

// Every kind of account logs in through one form. After this many wrong passwords in a row the
// account is locked for a while, so guessing from many addresses at once still gets nowhere.
export const MAX_WRONG_PASSWORDS = 10;
export const LOCK_MINUTES = 15;

/**
 * Logs in a customer, seller, delivery partner or admin. The role comes from the account, and
 * the answer to a wrong email or password never says which kind of account it was.
 */
export async function login({ email, password }) {
  const { rows } = await query('SELECT *, locked_until > now() AS is_locked FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (user?.is_locked) {
    throw new AppError(429, 'ACCOUNT_LOCKED', `Too many wrong passwords. Please try again in ${LOCK_MINUTES} minutes.`);
  }
  const matches = await bcrypt.compare(password, user?.password_hash ?? dummyHash);
  if (!user || !matches) {
    if (user) await countWrongPassword(user.id);
    throw unauthorized('Incorrect email or password.', 'INVALID_CREDENTIALS');
  }
  if (user.status !== 'ACTIVE') throw forbidden('Your account is blocked.', 'ACCOUNT_BLOCKED');
  if (user.failed_logins > 0) await query('UPDATE users SET failed_logins = 0 WHERE id = $1', [user.id]);
  return issueSession(pool, user);
}

/** One more wrong password. The last one allowed locks the account and starts the count again. */
const countWrongPassword = (userId) =>
  query(
    `UPDATE users SET
       locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END,
       failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END
     WHERE id = $1`,
    [userId, MAX_WRONG_PASSWORDS, LOCK_MINUTES],
  );

/** Swaps a refresh token for a new one. Each token works once. */
export async function refreshSession(token) {
  const invalid = unauthorized('Please log in again.', 'INVALID_REFRESH_TOKEN');
  if (!token) throw invalid;
  const tokenHash = hashRefreshToken(token);

  const session = await withTransaction(async (client) => {
    const { rows: used } = await client.query(
      `UPDATE refresh_tokens SET revoked_at = now()
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       RETURNING user_id, family_id`,
      [tokenHash],
    );
    if (!used[0]) return null;
    const { rows: users } = await client.query(
      "SELECT * FROM users WHERE id = $1 AND status = 'ACTIVE'",
      [used[0].user_id],
    );
    return users[0] ? issueSession(client, users[0], used[0].family_id) : null;
  });
  if (session) return session;

  // An old token used again suggests it was stolen: end every session from that login.
  await query(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE revoked_at IS NULL AND family_id IN (
       SELECT family_id FROM refresh_tokens
       WHERE token_hash = $1 AND revoked_at < now() - make_interval(secs => $2))`,
    [tokenHash, REUSE_GRACE_MS / 1000],
  );
  throw invalid;
}

export async function logout(token) {
  if (!token) return;
  await query(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE revoked_at IS NULL
       AND family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`,
    [hashRefreshToken(token)],
  );
}

/** Ends every session of an account, including access tokens already issued. Needs a transaction. */
export async function revokeAllSessions(client, userId) {
  afterCommit(client, () => disconnectUser(userId));
  await client.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [userId]);
  await client.query(
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
}

/** Confirms that the person using a logged-in session knows its password. */
export async function verifyPassword(userId, password, db = pool) {
  const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!(await bcrypt.compare(password, rows[0].password_hash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Your current password is incorrect.');
  }
}

export const changePassword = (userId, { currentPassword, newPassword }) =>
  withTransaction(async (client) => {
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
    await verifyPassword(userId, currentPassword, client);
    await revokeAllSessions(client, userId);
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [userId]);
    const { rows: updated } = await client.query(
      'UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1 RETURNING *',
      [userId, await bcrypt.hash(newPassword, BCRYPT_ROUNDS)],
    );
    return issueSession(client, updated[0]);
  });

/** For someone who forgot their password. Run by the operator: "npm run password:reset". */
export const resetPassword = (email, newPassword) =>
  withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, updated_at = now()
       WHERE email = $1 RETURNING *`,
      [email, await bcrypt.hash(newPassword, BCRYPT_ROUNDS)],
    );
    if (!rows[0]) return null;
    await revokeAllSessions(client, rows[0].id);
    return toPublicUser(rows[0]);
  });

/** Expired tokens are useless, so they only take up space. */
export async function deleteExpiredSessions() {
  const { rowCount } = await query('DELETE FROM refresh_tokens WHERE expires_at < now()');
  return rowCount;
}

export async function getAccount(userId) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [userId]);
  return toPublicUser(rows[0]);
}
