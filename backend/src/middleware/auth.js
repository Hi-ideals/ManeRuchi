import { query } from '../config/db.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';
import { forbidden, unauthorized } from '../utils/errors.js';

/**
 * Returns the account behind an access token. The account is read every time so
 * that blocking a user or changing a password takes effect immediately.
 */
export async function readSession(token) {
  if (!token) throw unauthorized();
  const claims = verifyAccessToken(token);
  const { rows } = await query(
    'SELECT id, role, status, token_version FROM users WHERE id = $1',
    [claims.sub],
  );
  const user = rows[0];
  if (!user || user.token_version !== claims.ver) throw unauthorized();
  if (user.status !== 'ACTIVE') throw forbidden('Your account is blocked.', 'ACCOUNT_BLOCKED');

  return { id: user.id, role: user.role };
}

export async function authenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  req.user = await readSession(scheme === 'Bearer' ? token : null);
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

/** Use after `requireRole('DELIVERY')` on anything only approved partners may do. */
export async function requireApprovedPartner(req, res, next) {
  const { rows } = await query('SELECT approval_status FROM delivery_partners WHERE user_id = $1', [
    req.user.id,
  ]);
  if (rows[0]?.approval_status !== 'APPROVED') {
    throw forbidden('Your account is not approved by the admin.', 'PARTNER_NOT_APPROVED');
  }
  next();
}
