import { query } from '../../config/db.js';
import { notFound } from '../../utils/errors.js';
import { listingImages } from '../../utils/image-store.js';
import { listQuery, searchFilter } from '../../utils/list-query.js';
import { KITCHEN_RATING, toRating } from '../reviews/ratings.js';

const toOwnProfile = (row) => ({
  kitchenName: row.kitchen_name,
  description: row.description,
  pickupAddress: row.pickup_address,
  city: row.city,
  pincode: row.pincode,
});

/** Returns null until the user has set up Seller Mode. */
export async function getOwnProfile(userId) {
  const { rows } = await query('SELECT * FROM seller_profiles WHERE user_id = $1', [userId]);
  return rows[0] ? toOwnProfile(rows[0]) : null;
}

export async function saveProfile(userId, input) {
  const { rows } = await query(
    `INSERT INTO seller_profiles (user_id, kitchen_name, description, pickup_address, city, pincode)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET
       kitchen_name = EXCLUDED.kitchen_name, description = EXCLUDED.description,
       pickup_address = EXCLUDED.pickup_address, city = EXCLUDED.city,
       pincode = EXCLUDED.pincode, updated_at = now()
     RETURNING *`,
    [userId, input.kitchenName, input.description, input.pickupAddress, input.city, input.pincode],
  );
  return toOwnProfile(rows[0]);
}

/** What anyone may see. The pickup address and contact details stay private. */
export async function getPublicProfile(sellerId) {
  const { rows } = await query(
    `SELECT s.user_id AS id, s.kitchen_name AS "kitchenName", s.description, s.city,
            s.created_at AS "sellingSince", ${KITCHEN_RATING('s.user_id')} AS rating
     FROM seller_profiles s JOIN users u ON u.id = s.user_id
     WHERE s.user_id = $1 AND u.status = 'ACTIVE'`,
    [sellerId],
  );
  if (!rows[0]) throw notFound('Seller not found.');
  return { ...rows[0], rating: toRating(rows[0].rating) };
}

const ON_SALE = "l.seller_id = s.user_id AND l.status = 'PUBLISHED' AND l.order_deadline > now() AND l.quantity_available > 0";

/**
 * Kitchens for customers to look through: those that have offered food at least once,
 * with food on sale now first. `deliverTo` leaves out kitchens that do not deliver there.
 */
export async function listKitchens({ q, deliverTo, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `s.user_id AS id, s.kitchen_name AS "kitchenName", s.description, s.city,
      s.created_at AS "sellingSince", ${KITCHEN_RATING('s.user_id')} AS rating,
      (SELECT count(*)::int FROM listings l WHERE ${ON_SALE}) AS "dishesOnSale",
      (SELECT i.file_key FROM listings l JOIN listing_images i ON i.listing_id = l.id
       WHERE l.seller_id = s.user_id AND l.status IN ('PUBLISHED', 'CLOSED')
       ORDER BY l.created_at DESC, i.position LIMIT 1) AS cover_key`,
    from: `seller_profiles s JOIN users u ON u.id = s.user_id AND u.status = 'ACTIVE'
      AND EXISTS (SELECT 1 FROM listings l WHERE l.seller_id = s.user_id AND l.status IN ('PUBLISHED', 'CLOSED'))`,
    filters: [
      searchFilter(q, ['s.kitchen_name', 's.city', 's.description']),
      [deliverTo, (p) => `(NOT (SELECT same_pin_area_only FROM platform_settings) OR left(s.pincode, 3) = left(${p}, 3))`],
    ],
    orderBy: `(SELECT count(*) FROM listings l WHERE ${ON_SALE}) DESC, s.kitchen_name, s.user_id`,
    page,
    pageSize,
  });
  return {
    kitchens: rows.map(({ cover_key: key, rating, ...kitchen }) => ({ ...kitchen, rating: toRating(rating), coverUrl: key && listingImages.urls(key).thumbUrl })),
    ...paging,
  };
}
