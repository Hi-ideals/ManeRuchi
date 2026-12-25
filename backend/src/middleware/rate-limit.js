import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

// Many phones share one address on Indian mobile networks, so limits per address stay generous.
const createLimiter = (limit, minutes, options) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...options,
    handler: (req, res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please try again later.')),
  });

export const createApiLimiter = () => createLimiter(3000, 5);
/** Stops password guessing. Only failed attempts count, so neighbours can keep logging in. */
export const createAuthLimiter = (limit = env.AUTH_RATE_LIMIT) =>
  createLimiter(limit, 15, { skipSuccessfulRequests: true });
/** Stops one address from creating accounts in bulk. */
export const createSignupLimiter = () =>
  createLimiter(env.AUTH_RATE_LIMIT * 2, 60, { skipFailedRequests: true });

/** Every request counts, so one address cannot send reset emails to many accounts. */
export const createResetLimiter = () => createLimiter(Math.max(10, Math.round(env.AUTH_RATE_LIMIT / 2)), 60);
