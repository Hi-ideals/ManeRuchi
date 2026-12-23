import { query } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { formatDate } from '../../utils/format.js';
import { notify } from '../notifications/notifications.service.js';
import { LISTING_FROM, LISTING_SELECT, toOwnListing, toPublicListing } from './listings.repository.js';

const RECENT_DAYS = 90;
// Food a customer can ask for: once offered, now sold out or closed, from a seller still active.
const ASKABLE = `l.status IN ('PUBLISHED', 'CLOSED') AND u.status = 'ACTIVE'
  AND NOT (l.status = 'PUBLISHED' AND l.order_deadline > now() AND l.quantity_available > 0)`;

export async function requestFood(customerId, listingId) {
  const { rows } = await query(
    `SELECT l.seller_id, ${ASKABLE} AS askable ${LISTING_FROM}
     WHERE l.id = $1 AND l.status IN ('PUBLISHED', 'CLOSED') AND u.status = 'ACTIVE'`,
    [listingId],
  );
  if (!rows[0]) throw notFound('This food is not available.');
  if (rows[0].seller_id === customerId) throw conflict('This is your own food.', 'OWN_LISTING');
  if (!rows[0].askable) throw conflict('You can order this food right now.', 'STILL_ON_SALE');
  await query(
    'INSERT INTO food_requests (listing_id, customer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [listingId, customerId],
  );
}

export const withdrawRequest = (customerId, listingId) =>
  query('DELETE FROM food_requests WHERE listing_id = $1 AND customer_id = $2', [listingId, customerId]);

export async function listOwnRequests(customerId) {
  const { rows } = await query('SELECT listing_id FROM food_requests WHERE customer_id = $1', [customerId]);
  return rows.map((row) => row.listing_id);
}

/**
 * Food that sold out or closed lately, once per dish of each kitchen, newest first.
 * Dishes that are on sale again right now are left out. Without `sellerId`, from every
 * kitchen, and `deliverTo` keeps only kitchens that deliver to that PIN code.
 */
export async function listPastFood({ sellerId = null, deliverTo = null } = {}) {
  const { rows } = await query(
    `SELECT * FROM (
       SELECT DISTINCT ON (l.seller_id, lower(l.title)) ${LISTING_SELECT.replace('SELECT', '')}
       ${LISTING_FROM}
       WHERE ($1::uuid IS NULL OR l.seller_id = $1) AND ${ASKABLE}
         AND l.created_at > now() - make_interval(days => $2)
         AND ($3::text IS NULL OR NOT (SELECT same_pin_area_only FROM platform_settings)
           OR left(s.pincode, 3) = left($3, 3))
         AND NOT EXISTS (
           SELECT 1 FROM listings same WHERE same.seller_id = l.seller_id AND lower(same.title) = lower(l.title)
             AND same.status = 'PUBLISHED' AND same.order_deadline > now() AND same.quantity_available > 0)
       ORDER BY l.seller_id, lower(l.title), l.created_at DESC
     ) latest ORDER BY created_at DESC LIMIT 24`,
    [sellerId, RECENT_DAYS, deliverTo],
  );
  return rows.map(toPublicListing);
}

/** The seller's food that customers asked for, most wanted first. */
export async function listRequestsForSeller(sellerId) {
  const { rows } = await query(
    `${LISTING_SELECT} ${LISTING_FROM}
     WHERE l.seller_id = $1 AND EXISTS (SELECT 1 FROM food_requests r WHERE r.listing_id = l.id)
     ORDER BY want_count DESC, l.created_at DESC LIMIT 50`,
    [sellerId],
  );
  return rows.map(toOwnListing);
}

/**
 * Tells everyone who asked that the food can be ordered again, and clears their requests.
 * `listing` is the row now on sale. Requests for the food it was copied from count too.
 */
export async function announceBack(client, listing) {
  const { rows } = await client.query(
    `DELETE FROM food_requests WHERE listing_id = ANY($1::uuid[]) RETURNING customer_id`,
    [[listing.id, listing.copied_from].filter(Boolean)],
  );
  const customers = [...new Set(rows.map((row) => row.customer_id))];
  if (!customers.length) return;
  const { rows: kitchens } = await client.query('SELECT kitchen_name FROM seller_profiles WHERE user_id = $1', [listing.seller_id]);
  await notify(client, customers, {
    type: 'FOOD_BACK',
    title: `${listing.title} is back 🎉`,
    body: `${kitchens[0].kitchen_name} is making it again for ${formatDate(listing.delivery_date)}. Order before it sells out.`,
    listingId: listing.id,
  });
}
