import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

const TIMEOUT_MS = 15_000;

/** `reason` is for logs and admins. Customers see only the general message. */
export class RazorpayError extends AppError {
  constructor(reason) {
    super(502, 'PAYMENT_GATEWAY_ERROR', 'The payment service had a problem. Please try again.');
    this.reason = reason;
  }
}

const notConfigured = () =>
  new AppError(503, 'PAYMENTS_NOT_CONFIGURED', 'Online payment is not available right now.');

async function call(method, path, body) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw notConfigured();
  const credentials = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
  try {
    const response = await fetch(`${env.RAZORPAY_API_URL}${path}`, {
      method,
      headers: {
        authorization: `Basic ${credentials.toString('base64')}`,
        'content-type': 'application/json',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;
    throw new Error(data?.error?.description ?? `HTTP ${response.status}`);
  } catch (error) {
    console.error(`Razorpay ${method} ${path} failed: ${error.message}`);
    throw new RazorpayError(error.message);
  }
}

const part = encodeURIComponent;

export const createRazorpayOrder = ({ amountPaise, receipt }) =>
  call('POST', '/orders', { amount: amountPaise, currency: 'INR', receipt });

export const fetchPayment = (id) => call('GET', `/payments/${part(id)}`);

export const listOrderPayments = async (orderId) =>
  (await call('GET', `/orders/${part(orderId)}/payments`)).items;

export const capturePayment = (id, amountPaise) =>
  call('POST', `/payments/${part(id)}/capture`, { amount: amountPaise, currency: 'INR' });

export const createRefund = (paymentId, { amountPaise, refundId }) =>
  call('POST', `/payments/${part(paymentId)}/refund`, {
    amount: amountPaise,
    notes: { refund_id: refundId },
  });

export const listRefunds = async (paymentId) =>
  (await call('GET', `/payments/${part(paymentId)}/refunds`)).items;

export const fetchRefund = (id) => call('GET', `/refunds/${part(id)}`);

function signatureMatches(secret, content, signature) {
  const expected = createHmac('sha256', secret).update(content).digest();
  const received = Buffer.from(signature ?? '', 'hex');
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** Checks the signature that Razorpay Checkout gives to the browser. */
export function isValidCheckout(razorpayOrderId, razorpayPaymentId, signature) {
  if (!env.RAZORPAY_KEY_SECRET) throw notConfigured();
  return signatureMatches(
    env.RAZORPAY_KEY_SECRET,
    `${razorpayOrderId}|${razorpayPaymentId}`,
    signature,
  );
}

/** `rawBody` must be the exact bytes received, before any JSON parsing. */
export function isValidWebhook(rawBody, signature) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw notConfigured();
  return signatureMatches(env.RAZORPAY_WEBHOOK_SECRET, rawBody, signature);
}
