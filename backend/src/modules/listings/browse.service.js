import { query } from '../../config/db.js';
import { notFound } from '../../utils/errors.js';
import { escapeLike } from '../../utils/list-query.js';
import { LISTING_FROM, LISTING_SELECT, toPublicListing } from './listings.repository.js';

const ORDER_BY = {
  soonest: 'l.delivery_date, l.order_deadline',
  closing: 'l.order_deadline',
  newest: 'l.created_at DESC',
  price_asc: 'l.price_paise',
  price_desc: 'l.price_paise DESC',
};

/** Lists food that can be ordered right now. */
export async function browseListings({ sort, page, pageSize, ...filters }) {
  const values = [];
  const where = [
    "l.status = 'PUBLISHED'",
    "u.status = 'ACTIVE'",
    'l.order_deadline > now()',
    'l.quantity_available > 0',
  ];
  const filter = (value, condition) => {
    if (value === undefined || value === '') return;
    values.push(value);
    where.push(condition(`$${values.length}`));
  };

  filter(filters.q && `%${escapeLike(filters.q)}%`, (p) =>
    `(l.title ILIKE ${p} OR l.description ILIKE ${p} OR s.kitchen_name ILIKE ${p})`);
  filter(filters.city, (p) => `lower(s.city) = lower(${p})`);
  filter(filters.pincode, (p) => `s.pincode = ${p}`);
  filter(filters.deliverTo, (p) =>
    `(NOT (SELECT same_pin_area_only FROM platform_settings) OR left(s.pincode, 3) = left(${p}, 3))`);
  // Food without a category is found by its title, so old listings still show up.
  filter(filters.categoryId, (p) => `(l.category_id = ${p} OR (l.category_id IS NULL AND EXISTS (
    SELECT 1 FROM categories c WHERE c.id = ${p} AND strpos(lower(l.title), lower(c.name)) > 0)))`);
  filter(filters.minPricePaise, (p) => `l.price_paise >= ${p}`);
  filter(filters.maxPricePaise, (p) => `l.price_paise <= ${p}`);
  filter(filters.deliveryFrom, (p) => `l.delivery_date >= ${p}`);
  filter(filters.deliveryTo, (p) => `l.delivery_date <= ${p}`);
  filter(filters.sellerId, (p) => `l.seller_id = ${p}`);

  const from = `${LISTING_FROM} WHERE ${where.join(' AND ')}`;
  const limit = `LIMIT $${values.length + 1} OFFSET $${values.length + 2}`;
  const [listings, count] = await Promise.all([
    query(`${LISTING_SELECT} ${from} ORDER BY ${ORDER_BY[sort]}, l.id ${limit}`, [
      ...values,
      pageSize,
      (page - 1) * pageSize,
    ]),
    query(`SELECT count(*)::int AS total ${from}`, values),
  ]);
  return {
    listings: listings.rows.map(toPublicListing),
    page,
    pageSize,
    total: count.rows[0].total,
  };
}

/** Expired and sold-out food stays viewable, with `isOrderable: false`. */
export async function getPublicListing(id) {
  const { rows } = await query(
    `${LISTING_SELECT} ${LISTING_FROM}
     WHERE l.id = $1 AND l.status = 'PUBLISHED' AND u.status = 'ACTIVE'`,
    [id],
  );
  if (!rows[0]) throw notFound('This food is not available.');
  return toPublicListing(rows[0]);
}
