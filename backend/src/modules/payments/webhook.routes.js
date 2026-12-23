import express, { Router } from 'express';
import { AppError } from '../../utils/errors.js';
import { handleWebhook } from './payments.service.js';
import { isValidWebhook } from './razorpay.js';

/** Must be mounted before express.json(), because the signature covers the raw bytes. */
export const webhookRouter = Router();

webhookRouter.post('/', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!isValidWebhook(body, req.get('x-razorpay-signature'))) {
    throw new AppError(400, 'INVALID_SIGNATURE', 'Invalid webhook signature.');
  }
  // If this fails, the error response makes Razorpay send the event again later.
  await handleWebhook(JSON.parse(body.toString('utf8')));
  res.json({ data: { received: true } });
});
