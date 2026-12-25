import { query, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { openDelivery } from '../delivery/dispatch.service.js';
import { changeStatus } from '../orders/order-status.js';
import {
  RazorpayError,
  capturePayment,
  createRazorpayOrder,
  fetchPayment,
  isValidCheckout,
  listOrderPayments,
} from './razorpay.js';
import { queueRefund, refreshRefund, sendRefund } from './refunds.service.js';
import { markOrdered } from '../bulk/bulk.service.js';

async function getOwnOrder(customerId, orderId) {
  const { rows } = await query(
    `SELECT o.*, o.reserved_until > now() AS is_payable, u.full_name, u.email, u.phone
     FROM orders o JOIN users u ON u.id = o.customer_id
     WHERE o.id = $1 AND o.customer_id = $2`,
    [orderId, customerId],
  );
  if (!rows[0]) throw notFound('Order not found.');
  return rows[0];
}

/** Returns what the browser needs to open Razorpay Checkout. Safe to call again. */
export async function startPayment(customerId, orderId) {
  const order = await getOwnOrder(customerId, orderId);
  if (order.status !== 'PENDING_PAYMENT' || !order.is_payable) {
    throw conflict('This order can no longer be paid.', 'ORDER_NOT_PAYABLE');
  }

  let razorpayOrderId = order.razorpay_order_id;
  if (!razorpayOrderId) {
    const created = await createRazorpayOrder({
      amountPaise: order.total_paise,
      receipt: `MR${order.order_number}`,
    });
    // If two requests got here together, both use the id that was stored first.
    const { rows } = await query(
      `UPDATE orders SET razorpay_order_id = COALESCE(razorpay_order_id, $2)
       WHERE id = $1 RETURNING razorpay_order_id`,
      [orderId, created.id],
    );
    razorpayOrderId = rows[0].razorpay_order_id;
  }

  return {
    keyId: env.RAZORPAY_KEY_ID,
    razorpayOrderId,
    amountPaise: order.total_paise,
    currency: 'INR',
    payBefore: order.reserved_until,
    customer: { name: order.full_name, email: order.email, phone: order.phone },
  };
}

/**
 * Stores a captured payment exactly once and marks its order as paid. Money that
 * arrives for an order that cannot accept it is refunded in full.
 */
async function recordCapturedPayment(payment) {
  const refundId = await withTransaction(async (client) => {
    const { rows: orders } = await client.query(
      'SELECT * FROM orders WHERE razorpay_order_id = $1 FOR UPDATE',
      [payment.order_id],
    );
    const order = orders[0];
    const { rows: stored } = await client.query(
      `INSERT INTO payments (order_id, razorpay_payment_id, amount_paise, method, status)
       VALUES ($1, $2, $3, $4, 'CAPTURED')
       ON CONFLICT (razorpay_payment_id) DO UPDATE
         SET status = 'CAPTURED', error_description = NULL
         WHERE payments.status = 'FAILED'
       RETURNING *`,
      [order.id, payment.id, payment.amount, payment.method ?? null],
    );
    // Nothing returned: the webhook and the browser both reported it, and it is done.
    if (!stored[0]) return null;

    if (payment.amount !== order.total_paise || payment.currency !== 'INR') {
      return queueRefund(client, stored[0], 'The amount paid did not match the order');
    }
    if (order.status !== 'PENDING_PAYMENT') {
      const reason = order.paid_at ? 'The order was paid twice' : 'Paid after the order had closed';
      return queueRefund(client, stored[0], reason);
    }
    await client.query('UPDATE orders SET paid_at = now() WHERE id = $1', [order.id]);
    await changeStatus(client, order, 'PAID');
    await markOrdered(client, order.listing_id);
    // Pickup orders never reach delivery partners.
    if (order.fulfilment === 'DELIVERY') await openDelivery(client, order);
    return null;
  });
  if (refundId) await sendRefund(refundId);
}

/** Asks Razorpay for the payment's real state, so nothing sent by a client is trusted. */
async function settlePayment(razorpayPaymentId, razorpayOrderId) {
  let payment = await fetchPayment(razorpayPaymentId);
  if (payment.order_id !== razorpayOrderId) {
    throw new AppError(400, 'PAYMENT_MISMATCH', 'This payment belongs to another order.');
  }
  if (payment.status === 'authorized') {
    try {
      payment = await capturePayment(payment.id, payment.amount);
    } catch (error) {
      // Razorpay may have captured it by itself a moment earlier.
      if (!(error instanceof RazorpayError)) throw error;
      payment = await fetchPayment(razorpayPaymentId);
    }
  }
  if (payment.status === 'captured') await recordCapturedPayment(payment);
  return payment.status;
}

/**
 * Asks Razorpay whether money came in for an order, and records it if so. Used before an
 * unpaid order expires, because the browser and the webhook may both have missed a payment.
 * Returns false when Razorpay could not be asked, so the order should wait.
 */
export async function collectMissedPayments(razorpayOrderId) {
  try {
    for (const payment of await listOrderPayments(razorpayOrderId)) {
      if (['authorized', 'captured'].includes(payment.status)) {
        await settlePayment(payment.id, razorpayOrderId);
      }
    }
    return true;
  } catch (error) {
    // Without payment keys no payment can have been made.
    if (error.code === 'PAYMENTS_NOT_CONFIGURED') return true;
    if (error instanceof RazorpayError) return false;
    throw error;
  }
}

export async function verifyPayment(customerId, orderId, { razorpayPaymentId, razorpaySignature }) {
  const order = await getOwnOrder(customerId, orderId);
  if (
    !order.razorpay_order_id ||
    !isValidCheckout(order.razorpay_order_id, razorpayPaymentId, razorpaySignature)
  ) {
    throw new AppError(400, 'INVALID_PAYMENT_SIGNATURE', 'The payment could not be verified.');
  }
  const status = await settlePayment(razorpayPaymentId, order.razorpay_order_id);
  if (status !== 'captured' && status !== 'refunded') {
    throw conflict('The payment is not complete yet.', 'PAYMENT_NOT_COMPLETE');
  }
}

async function recordFailedPayment(payment) {
  await query(
    `INSERT INTO payments
       (order_id, razorpay_payment_id, amount_paise, method, status, error_description)
     SELECT id, $2, $3, $4, 'FAILED', $5 FROM orders WHERE razorpay_order_id = $1
     ON CONFLICT (razorpay_payment_id) DO NOTHING`,
    [
      payment.order_id, payment.id, payment.amount, payment.method ?? null,
      payment.error_description ?? null,
    ],
  );
}

/** Handles an event whose signature was already checked. Razorpay may send it many times. */
export async function handleWebhook({ event, payload }) {
  const payment = payload?.payment?.entity;
  const refund = payload?.refund?.entity;

  if (['payment.authorized', 'payment.captured', 'order.paid'].includes(event)) {
    // The same Razorpay account may serve other websites. Leave their payments alone.
    const { rowCount } = await query('SELECT 1 FROM orders WHERE razorpay_order_id = $1', [
      payment?.order_id ?? null,
    ]);
    if (rowCount) await settlePayment(payment.id, payment.order_id);
  } else if (event === 'payment.failed' && payment?.order_id) {
    await recordFailedPayment(payment);
  } else if (['refund.processed', 'refund.failed'].includes(event) && refund) {
    await refreshRefund(refund.id);
  }
}
