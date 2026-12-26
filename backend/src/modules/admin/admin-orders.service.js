import { query, withTransaction } from '../../config/db.js';
import { indiaDate } from '../../utils/dates.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { listQuery, searchFilter } from '../../utils/list-query.js';
import { queueRefund, sendRefund } from '../payments/refunds.service.js';

/** Lets the admin search by 'MR100001' as it is shown everywhere. */
const ORDER_NUMBER = "('MR' || o.order_number)";

export async function listOrders({ q, status, deliveryDate, unassigned, overdue, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `o.id, ${ORDER_NUMBER} AS "orderNumber", o.title, o.quantity, o.status,
      o.total_paise AS "totalPaise", o.delivery_date AS "deliveryDate",
      to_char(o.delivery_time, 'HH24:MI') AS "deliveryTime", o.fulfilment,
      c.full_name AS "customerName", s.kitchen_name AS "kitchenName",
      du.full_name AS "partnerName", d.status AS "deliveryStatus", o.created_at AS "createdAt"`,
    from: `orders o
      JOIN users c ON c.id = o.customer_id
      JOIN seller_profiles s ON s.user_id = o.seller_id
      LEFT JOIN deliveries d ON d.order_id = o.id
      LEFT JOIN users du ON du.id = d.partner_id`,
    filters: [
      searchFilter(q, [ORDER_NUMBER, 'o.title', 'c.full_name', 'c.phone', 's.kitchen_name']),
      [status, (p) => `o.status = ${p}`],
      [deliveryDate, (p) => `o.delivery_date = ${p}`],
      [unassigned || undefined, (p) => `(d.status = 'OPEN') = ${p}`],
      [overdue ? indiaDate() : undefined, (p) => `(o.delivery_date < ${p}
        AND o.status IN ('PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'))`],
    ],
    // Orders still waiting for a partner are most urgent when their delivery is soonest.
    orderBy: unassigned || overdue ? 'o.delivery_date, o.id' : 'o.created_at DESC, o.id',
    page,
    pageSize,
  });
  return { orders: rows, ...paging };
}

const person = (alias) =>
  `json_build_object('id', ${alias}.id, 'name', ${alias}.full_name, 'phone', ${alias}.phone,
     'email', ${alias}.email)`;

export async function getOrder(id) {
  const { rows } = await query(
    `SELECT o.id, ${ORDER_NUMBER} AS "orderNumber", o.listing_id AS "listingId", o.title, o.quantity,
       o.unit_price_paise AS "unitPricePaise", o.delivery_charge_paise AS "deliveryChargePaise",
       o.total_paise AS "totalPaise", o.commission_paise AS "commissionPaise", o.status,
       o.cancel_reason AS "cancelReason", o.preparation_date AS "preparationDate", o.fulfilment,
       o.wrong_pickup_codes AS "wrongPickupCodes", o.completed_note AS "completedNote",
       o.delivery_date AS "deliveryDate", to_char(o.delivery_time, 'HH24:MI') AS "deliveryTime",
       o.delivery_address AS "deliveryAddress",
       o.created_at AS "createdAt", o.paid_at AS "paidAt",
       ${person('c')} AS customer, ${person('su')} AS seller,
       s.kitchen_name AS "kitchenName", s.pickup_address AS "pickupAddress",
       CASE WHEN d.order_id IS NOT NULL THEN json_build_object(
         'status', d.status, 'acceptedAt', d.accepted_at, 'pickedUpAt', d.picked_up_at,
         'deliveredAt', d.delivered_at, 'wrongCodes', d.wrong_codes,
         'completedNote', d.completed_note,
         'partner', CASE WHEN du.id IS NOT NULL THEN ${person('du')} END) END AS delivery
     FROM orders o
     JOIN users c ON c.id = o.customer_id
     JOIN users su ON su.id = o.seller_id
     JOIN seller_profiles s ON s.user_id = o.seller_id
     LEFT JOIN deliveries d ON d.order_id = o.id
     LEFT JOIN users du ON du.id = d.partner_id
     WHERE o.id = $1`,
    [id],
  );
  if (!rows[0]) throw notFound('Order not found.');

  const [timeline, deliveryEvents, payments, complaints] = await Promise.all([
    query(
      `SELECT h.to_status AS status, u.full_name AS "changedBy", h.created_at AS at
       FROM order_status_history h LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.order_id = $1 ORDER BY h.id`,
      [id],
    ),
    query(
      `SELECT e.event, p.full_name AS partner, u.full_name AS "changedBy", e.note, e.created_at AS at
       FROM delivery_events e
       JOIN users p ON p.id = e.partner_id JOIN users u ON u.id = e.changed_by
       WHERE e.order_id = $1 ORDER BY e.id`,
      [id],
    ),
    query(
      `SELECT p.id, p.razorpay_payment_id AS "razorpayPaymentId", p.amount_paise AS "amountPaise",
              p.method, p.status, p.error_description AS "errorDescription",
              p.created_at AS "createdAt",
              CASE WHEN r.id IS NOT NULL THEN json_build_object('id', r.id, 'status', r.status,
                'amountPaise', r.amount_paise, 'reason', r.reason) END AS refund
       FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id
       WHERE p.order_id = $1 ORDER BY p.created_at, p.id`,
      [id],
    ),
    query(
      `SELECT id, status, created_at AS "createdAt" FROM complaints
       WHERE order_id = $1 ORDER BY created_at`,
      [id],
    ),
  ]);
  return {
    ...rows[0],
    timeline: timeline.rows,
    deliveryEvents: deliveryEvents.rows,
    payments: payments.rows,
    complaints: complaints.rows,
  };
}

export async function listPayments({ q, status, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `p.id, o.id AS "orderId", ${ORDER_NUMBER} AS "orderNumber",
      c.full_name AS "customerName", p.razorpay_payment_id AS "razorpayPaymentId",
      p.amount_paise AS "amountPaise", p.method, p.status,
      p.error_description AS "errorDescription", r.status AS "refundStatus",
      r.amount_paise AS "refundPaise", p.created_at AS "createdAt"`,
    from: `payments p JOIN orders o ON o.id = p.order_id JOIN users c ON c.id = o.customer_id
      LEFT JOIN refunds r ON r.payment_id = p.id`,
    filters: [
      searchFilter(q, [ORDER_NUMBER, 'p.razorpay_payment_id', 'c.full_name', 'c.phone']),
      [status, (p) => `p.status = ${p}`],
    ],
    orderBy: 'p.created_at DESC, p.id',
    page,
    pageSize,
  });
  return { payments: rows, ...paging };
}

/**
 * Refunds a delivered order in full or in part, for example after a complaint.
 * Optionally takes some of it from what the seller is still owed.
 */
export async function refundDeliveredOrder(adminId, id, input) {
  const { amountPaise, sellerDeductionPaise, reason } = input;
  const refundId = await withTransaction(async (client) => {
    const { rows: orders } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [
      id,
    ]);
    if (!orders[0]) throw notFound('Order not found.');
    if (orders[0].status !== 'DELIVERED') {
      throw conflict('Only delivered orders are refunded here. Cancel this one instead.', 'NOT_DELIVERED');
    }

    const { rows: payments } = await client.query(
      `SELECT p.* FROM payments p LEFT JOIN refunds r ON r.payment_id = p.id
       WHERE p.order_id = $1 AND p.status = 'CAPTURED' AND r.id IS NULL`,
      [id],
    );
    if (!payments[0]) throw conflict('This order was already refunded.', 'ALREADY_REFUNDED');
    if (amountPaise > payments[0].amount_paise) {
      throw new AppError(400, 'REFUND_TOO_HIGH', 'The refund is more than the customer paid.');
    }

    if (sellerDeductionPaise > 0) {
      const { rows: earnings } = await client.query(
        "SELECT * FROM earnings WHERE order_id = $1 AND kind = 'SELLER' FOR UPDATE",
        [id],
      );
      if (earnings[0].payout_id) {
        throw conflict('The seller was already paid for this order.', 'SELLER_ALREADY_PAID');
      }
      if (sellerDeductionPaise > earnings[0].net_paise) {
        throw new AppError(400, 'DEDUCTION_TOO_HIGH', 'The deduction is more than the seller earned.');
      }
      await client.query('UPDATE earnings SET deduction_paise = $2 WHERE id = $1', [
        earnings[0].id,
        sellerDeductionPaise,
      ]);
    }
    return queueRefund(client, { id: payments[0].id, amount_paise: amountPaise }, reason, adminId);
  });
  await sendRefund(refundId);
  return getOrder(id);
}
