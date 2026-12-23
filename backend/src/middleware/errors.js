import { AppError, conflict, notFound } from '../utils/errors.js';

const uniqueMessages = {
  users_email_key: 'An account with this email already exists.',
  users_phone_key: 'An account with this phone number already exists.',
  categories_name_key: 'A category with this name already exists.',
  complaints_one_open_key: 'You already have an open complaint about this order.',
  payouts_reference_key: 'This transaction number was already recorded.',
};

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.code === '23505') {
    return conflict(uniqueMessages[error.constraint] ?? 'This record already exists.', 'DUPLICATE');
  }
  // Errors from Express itself, such as malformed JSON or an oversized body.
  if (error.expose && error.status >= 400 && error.status < 500) {
    return new AppError(error.status, 'BAD_REQUEST', 'The request could not be read.');
  }
  return null;
}

export function notFoundHandler(req, res, next) {
  next(notFound('This endpoint does not exist.'));
}

// Express recognises error handlers by their four parameters.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const known = toAppError(error);
  if (!known) console.error(`${req.method} ${req.path} failed:`, error);

  const { status, code, message, details } =
    known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  res.status(status).json({ error: { code, message, details } });
}
