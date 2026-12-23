import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';

const ALGORITHM = 'HS256';

export const signAccessToken = (user) =>
  jwt.sign({ role: user.role, ver: user.token_version }, env.JWT_ACCESS_SECRET, {
    algorithm: ALGORITHM,
    subject: user.id,
    expiresIn: Math.round(env.ACCESS_TOKEN_MINUTES * 60),
  });

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: [ALGORITHM] });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw unauthorized('Your session has expired.', 'TOKEN_EXPIRED');
    }
    throw unauthorized();
  }
}

export const createRefreshToken = () => randomBytes(48).toString('base64url');
/** Only this hash is stored, so a leaked database does not expose live sessions. */
export const hashRefreshToken = (token) => createHash('sha256').update(token).digest('hex');
