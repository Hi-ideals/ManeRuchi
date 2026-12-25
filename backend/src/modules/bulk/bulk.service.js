import { query, withTransaction } from '../../config/db.js';
import { indiaDate } from '../../utils/dates.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { formatDate, formatPaise } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';

const MAX_OPEN_PER_CUSTOMER = 3;
const LATEST_DAYS_AHEAD = 30;

const invalid = (field, message) => new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);
const daysFromToday = (days) => indiaDate(new Date(Date.now() + days * 86_400_000));

const SELECT = `
  SELECT b.*, s.kitchen_name, c.full_name AS customer_name,
         l.order_deadline AS offer_deadline
  FROM bulk_requests b
  JOIN seller_profiles s ON s.user_id = b.seller_id
  JOIN users c ON c.id = b.customer_id
  LEFT JOIN listings l ON l.id = b.offer_listing_id`;

/** An offer that was not paid in time, or a question whose day has come, has expired. */
function statusOf(row) {
  if (row.status === 'PENDING' && row.delivery_date <= indiaDate()) return 'EXPIRED';
  if (row.status === 'ACCEPTED' && row.offer_deadline <= new Date()) return 'EXPIRED';
  return row.status;
}

const firstName = (name) => name.trim().split(/\s+/)[0];

const toRequest = (row, asSeller) => ({
  id: row.id,
  status: statusOf(row),
  title: row.title,
  quantity: row.quantity,
  deliveryDate: row.delivery_date,
  fulfilment: row.fulfilment,
  note: row.note,
  unitPricePaise: row.unit_price_paise,
  foodTotalPaise: row.unit_price_paise ? row.unit_price_paise * row.quantity : null,
  sellerNote: row.seller_note,
  payBefore: row.offer_deadline ?? null,
  offerListingId: row.offer_listing_id,
  listingId: row.listing_id,
  createdAt: row.created_at,
  respondedAt: row.responded_at,
  kitchen: { id: row.seller_id, name: row.kitchen_name },
  // Sellers see only the first name, as on an order before it is paid.
  ...(asSeller && { customerName: firstName(row.customer_name) }),
});

async function readOne(db, requestId, asSeller) {
  const { rows } = await db.query(`${SELECT} WHERE b.id = $1`, [requestId]);
  return toRequest(rows[0], asSeller);
}

/** A customer asks a kitchen for many plates on a later day. The kitchen is told at once. */
export const createRequest = (customerId, input) =>
  withTransaction(async (client) => {
    if (input.sellerId === customerId) throw conflict('You cannot ask your own kitchen.', 'OWN_KITCHEN');
    if (input.deliveryDate <= indiaDate()) {
      throw invalid('deliveryDate', 'A kitchen needs time to cook a big order. Choose tomorrow or later.');
    }
    if (input.deliveryDate > daysFromToday(LATEST_DAYS_AHEAD)) {
      throw invalid('deliveryDate', `Choose a day within the next ${LATEST_DAYS_AHEAD} days.`);
    }
    const { rowCount: isOpen } = await client.query(
      `SELECT 1 FROM seller_profiles s
       JOIN users u ON u.id = s.user_id AND u.status = 'ACTIVE'
       JOIN seller_applications a ON a.user_id = s.user_id AND a.approval_status = 'APPROVED'
       WHERE s.user_id = $1`,
      [input.sellerId],
    );
    if (!isOpen) throw notFound('This kitchen is not taking orders.');
    if (input.listingId) {
      const { rowCount } = await client.query('SELECT 1 FROM listings WHERE id = $1 AND seller_id = $2', [input.listingId, input.sellerId]);
      if (!rowCount) throw notFound('This food is not from this kitchen.');
    }
    // A few at a time per customer, so no kitchen is flooded.
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [customerId]);
    const { rows: open } = await client.query(
      "SELECT count(*)::int AS total FROM bulk_requests WHERE customer_id = $1 AND status = 'PENDING' AND delivery_date > $2",
      [customerId, indiaDate()],
    );
    if (open[0].total >= MAX_OPEN_PER_CUSTOMER) {
      throw conflict(`You already have ${MAX_OPEN_PER_CUSTOMER} requests waiting. Wait for an answer first.`, 'TOO_MANY_REQUESTS_OPEN');
    }
    const { rows } = await client.query(
      `INSERT INTO bulk_requests (customer_id, seller_id, listing_id, title, quantity, delivery_date, fulfilment, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [customerId, input.sellerId, input.listingId ?? null, input.title, input.quantity, input.deliveryDate, input.fulfilment, input.note],
    );
    await notify(client, [input.sellerId], {
      type: 'BULK_REQUESTED',
      title: `Bulk order request: ${input.quantity} plates 🍱`,
      body: `${input.title} × ${input.quantity} for ${formatDate(input.deliveryDate)}. Answer with your price.`,
    });
    return readOne(client, rows[0].id, false);
  });

export async function listForCustomer(customerId) {
  const { rows } = await query(`${SELECT} WHERE b.customer_id = $1 ORDER BY b.created_at DESC LIMIT 50`, [customerId]);
  return rows.map((row) => toRequest(row, false));
}

/** Waiting ones first, then the rest, newest first. */
export async function listForSeller(sellerId) {
  const { rows } = await query(
    `${SELECT} WHERE b.seller_id = $1
     ORDER BY (b.status = 'PENDING' AND b.delivery_date > $2) DESC, b.created_at DESC LIMIT 100`,
    [sellerId, indiaDate()],
  );
  return rows.map((row) => toRequest(row, true));
}

export async function getForCustomer(customerId, requestId) {
  const { rows } = await query(`${SELECT} WHERE b.id = $1 AND b.customer_id = $2`, [requestId, customerId]);
  if (!rows[0]) throw notFound('Request not found.');
  return toRequest(rows[0], false);
}

async function lockForSeller(client, sellerId, requestId) {
  const { rows } = await client.query(`${SELECT} WHERE b.id = $1 AND b.seller_id = $2 FOR UPDATE OF b`, [requestId, sellerId]);
  if (!rows[0]) throw notFound('Request not found.');
  if (statusOf(rows[0]) !== 'PENDING') throw conflict('This request was already answered or has expired.', 'REQUEST_CLOSED');
  return rows[0];
}

/**
 * The kitchen says yes with a price per plate. A private listing is made for exactly this request,
 * which only this customer can order, until the start of the delivery day.
 */
export const acceptRequest = (sellerId, requestId, { unitPricePaise, message }) =>
  withTransaction(async (client) => {
    const request = await lockForSeller(client, sellerId, requestId);
    const { rows: from } = request.listing_id
      ? await client.query('SELECT description, category_id FROM listings WHERE id = $1', [request.listing_id])
      : { rows: [] };
    const { rows: listings } = await client.query(
      `INSERT INTO listings (seller_id, title, description, food_type, price_paise, quantity_total, quantity_available,
         preparation_date, delivery_date, order_deadline, status, category_id, offers_delivery, offers_pickup)
       VALUES ($1, $2, $3, 'VEG', $4, $5, $5, $6, $6, ($6::date)::timestamp AT TIME ZONE 'Asia/Kolkata', 'BULK', $7, $8, $9)
       RETURNING id`,
      [
        sellerId, request.title, from[0]?.description || `Bulk order of ${request.quantity} plates.`, unitPricePaise,
        request.quantity, request.delivery_date, from[0]?.category_id ?? null,
        request.fulfilment === 'DELIVERY', request.fulfilment === 'PICKUP',
      ],
    );
    await client.query(
      `UPDATE bulk_requests SET status = 'ACCEPTED', unit_price_paise = $2, seller_note = $3, offer_listing_id = $4,
         responded_at = now()
       WHERE id = $1`,
      [requestId, unitPricePaise, message || null, listings[0].id],
    );
    await notify(client, [request.customer_id], {
      type: 'BULK_ACCEPTED',
      title: `${request.kitchen_name} said yes 🎉`,
      body: `${request.title} × ${request.quantity} at ${formatPaise(unitPricePaise)} a plate. Pay before ${formatDate(request.delivery_date)} to confirm.`,
    });
    return readOne(client, requestId, true);
  });

export const declineRequest = (sellerId, requestId, { reason }) =>
  withTransaction(async (client) => {
    const request = await lockForSeller(client, sellerId, requestId);
    await client.query(
      "UPDATE bulk_requests SET status = 'DECLINED', seller_note = $2, responded_at = now() WHERE id = $1",
      [requestId, reason || null],
    );
    await notify(client, [request.customer_id], {
      type: 'BULK_DECLINED',
      title: `${request.kitchen_name} cannot take this order`,
      body: reason || `${request.title} × ${request.quantity} for ${formatDate(request.delivery_date)} is not possible this time.`,
    });
    return readOne(client, requestId, true);
  });

/** The customer changes their mind before paying. An offer made for them is taken off. */
export const cancelRequest = (customerId, requestId) =>
  withTransaction(async (client) => {
    const { rows } = await client.query(`${SELECT} WHERE b.id = $1 AND b.customer_id = $2 FOR UPDATE OF b`, [requestId, customerId]);
    if (!rows[0]) throw notFound('Request not found.');
    if (!['PENDING', 'ACCEPTED'].includes(rows[0].status)) throw conflict('This request cannot be cancelled now.', 'REQUEST_CLOSED');
    await client.query("UPDATE bulk_requests SET status = 'CANCELLED' WHERE id = $1", [requestId]);
    if (rows[0].offer_listing_id) await client.query("UPDATE listings SET status = 'CLOSED' WHERE id = $1", [rows[0].offer_listing_id]);
    return readOne(client, requestId, false);
  });

/** Called when an order is paid: the request it came from has become an order. */
export const markOrdered = (client, listingId) =>
  client.query("UPDATE bulk_requests SET status = 'ORDERED' WHERE offer_listing_id = $1 AND status = 'ACCEPTED'", [listingId]);
