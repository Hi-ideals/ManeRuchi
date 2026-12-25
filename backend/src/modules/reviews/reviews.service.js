import { query, withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { listQuery } from '../../utils/list-query.js';
import { notify } from '../notifications/notifications.service.js';
import { toRating } from './ratings.js';

// Others see a first name and an initial, never the full name.
const SHORT_NAME = `split_part(c.full_name, ' ', 1)
  || CASE WHEN strpos(c.full_name, ' ') > 0 THEN ' ' || left(split_part(c.full_name, ' ', 2), 1) || '.' ELSE '' END`;

const toReview = (row) => ({
  id: row.id,
  rating: row.rating,
  comment: row.comment,
  customerName: row.customer_name,
  title: row.title,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** `[[value, (p) => condition]]` into a WHERE clause and its values. */
function toWhere(filters) {
  const values = filters.map(([value]) => value);
  return { where: filters.map(([, condition], i) => condition(`$${i + 1}`)).join(' AND '), values };
}

/** How many gave 5 stars, 4 stars and so on, plus the average. */
async function summarise(filters) {
  const { where, values } = toWhere(filters);
  const { rows } = await query(
    `SELECT round(avg(rv.rating), 1) AS average, count(*) AS count, array_agg(rv.rating) AS ratings
     FROM reviews rv WHERE ${where}`,
    values,
  );
  const ratings = rows[0].ratings ?? [];
  return {
    ...toRating(rows[0]),
    stars: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: ratings.filter((r) => r === stars).length })),
  };
}

/** Reviews with words first, newest first. */
async function listReviews(filters, { page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `rv.*, ${SHORT_NAME} AS customer_name`,
    from: 'reviews rv JOIN users c ON c.id = rv.customer_id',
    filters,
    orderBy: "(rv.comment <> '') DESC, rv.created_at DESC, rv.id",
    page,
    pageSize,
  });
  return { reviews: rows.map(toReview), ...paging };
}

async function summaryAndList(filters, paging) {
  const [summary, list] = await Promise.all([summarise(filters), listReviews(filters, paging)]);
  return { summary, ...list };
}

/** Reviews of the dish this listing belongs to. */
export async function listDishReviews(listingId, paging) {
  const { rows } = await query('SELECT seller_id, title FROM listings WHERE id = $1', [listingId]);
  if (!rows[0]) throw notFound('This food is not available.');
  return summaryAndList([
    [rows[0].seller_id, (p) => `rv.seller_id = ${p}`],
    [rows[0].title, (p) => `lower(rv.title) = lower(${p})`],
  ], paging);
}

/** Every review of a kitchen's food. */
export const listKitchenReviews = (sellerId, paging) =>
  summaryAndList([[sellerId, (p) => `rv.seller_id = ${p}`]], paging);

/**
 * The customer rates a finished order, or changes what they said. Only food that reached them,
 * delivered or picked up, can be rated, and only by the person who ordered it.
 */
export async function saveReview(customerId, orderId, { rating, comment }) {
  return withTransaction(async (client) => {
    const { rows: orders } = await client.query(
      'SELECT * FROM orders WHERE id = $1 AND customer_id = $2 FOR UPDATE',
      [orderId, customerId],
    );
    const order = orders[0];
    if (!order) throw notFound('Order not found.');
    if (order.status !== 'DELIVERED') {
      throw conflict('You can rate the food once you have it.', 'ORDER_NOT_FINISHED');
    }
    const { rows } = await client.query(
      `INSERT INTO reviews (order_id, customer_id, seller_id, listing_id, title, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (order_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = now()
       RETURNING *, (xmax = 0) AS is_new`,
      [order.id, customerId, order.seller_id, order.listing_id, order.title, rating, comment],
    );
    if (rows[0].is_new) {
      await notify(client, [order.seller_id], {
        type: 'REVIEW_RECEIVED',
        title: `${'⭐'.repeat(rating)} for ${order.title}`,
        body: comment ? `"${comment.length > 120 ? `${comment.slice(0, 117)}...` : comment}"` : 'A customer rated your food.',
        orderId: order.id,
        listingId: order.listing_id,
      });
    }
    return toOwnReview(rows[0]);
  });
}

export const toOwnReview = (row) => row && ({
  id: row.id,
  rating: row.rating,
  comment: row.comment,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export async function deleteOwnReview(customerId, orderId) {
  const { rowCount } = await query('DELETE FROM reviews WHERE order_id = $1 AND customer_id = $2', [orderId, customerId]);
  if (!rowCount) throw notFound('Review not found.');
}

/** For the admin: every review, newest first, to remove rude or false ones. */
export async function listAllReviews({ rating, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `rv.*, c.full_name AS customer_name, s.kitchen_name`,
    from: 'reviews rv JOIN users c ON c.id = rv.customer_id JOIN seller_profiles s ON s.user_id = rv.seller_id',
    filters: [[rating, (p) => `rv.rating = ${p}`]],
    orderBy: 'rv.created_at DESC, rv.id',
    page,
    pageSize,
  });
  return {
    reviews: rows.map((row) => ({
      ...toReview(row),
      orderId: row.order_id,
      listingId: row.listing_id,
      seller: { id: row.seller_id, kitchenName: row.kitchen_name },
      customer: { id: row.customer_id, name: row.customer_name },
    })),
    ...paging,
  };
}

export async function removeReview(reviewId) {
  const { rowCount } = await query('DELETE FROM reviews WHERE id = $1', [reviewId]);
  if (!rowCount) throw notFound('Review not found.');
}
