import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { query, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/errors.js';
import { render } from '../email/layout.js';
import { appUrl, sendNow } from '../email/mailer.js';
import { revokeAllSessions } from './auth.service.js';

const BCRYPT_ROUNDS = 12;
export const LINK_MINUTES = 30;
// One email per account in this time, so nobody can flood someone's inbox.
const WAIT_MINUTES = 2;

const hash = (token) => createHash('sha256').update(token).digest('hex');

function resetEmail(user, link) {
  return {
    to: user.email,
    subject: 'Reset your Mane Ruchi password',
    ...render({
      heading: 'Reset your password',
      intro: `Hi ${user.full_name.trim().split(/\s+/)[0]}, someone asked to reset the password of your Mane Ruchi account. If it was you, choose a new password here.`,
      button: { label: 'Choose a new password', url: link },
      note: `The link works once, for ${LINK_MINUTES} minutes.\nIf you did not ask for this, ignore this email. Your password stays the same.`,
    }),
  };
}

/**
 * Emails a reset link if the address has an account. The answer is the same either way and
 * comes at once, so it never shows whether an email is registered.
 */
export async function requestPasswordReset(email) {
  const { rows } = await query(
    `SELECT id, email, full_name FROM users u
     WHERE email = $1 AND status = 'ACTIVE' AND deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM password_resets r WHERE r.user_id = u.id
                       AND r.created_at > now() - make_interval(mins => $2))`,
    [email, WAIT_MINUTES],
  );
  const user = rows[0];
  if (!user) return;

  // In the link's #fragment, which browsers never send to any server or in a Referer.
  const token = randomBytes(32).toString('base64url');
  await withTransaction(async (client) => {
    // Only the newest link works.
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
    await client.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [user.id, hash(token), LINK_MINUTES],
    );
  });
  sendNow(resetEmail(user, `${appUrl()}/reset-password#token=${token}`))
    .catch((error) => console.error('Password reset email failed:', error.message));
}

const invalidLink = () => new AppError(
  400,
  'RESET_LINK_INVALID',
  'This link has expired or was already used. Ask for a new one.',
);

/** Sets the new password, signs the account out everywhere and lifts any lock. */
export const resetPasswordWithToken = (token, password) =>
  withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT r.id, r.user_id FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now()
         AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
       FOR UPDATE OF r`,
      [hash(token)],
    );
    if (!rows[0]) throw invalidLink();
    const { user_id: userId } = rows[0];
    await client.query(
      `UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, updated_at = now()
       WHERE id = $1`,
      [userId, await bcrypt.hash(password, BCRYPT_ROUNDS)],
    );
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [userId]);
    await revokeAllSessions(client, userId);
  });
