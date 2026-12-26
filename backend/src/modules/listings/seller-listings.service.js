import { pool, query, withTransaction } from '../../config/db.js';
import { hhmm, indiaDate, indiaMoment } from '../../utils/dates.js';
import { AppError, conflict, forbidden, notFound } from '../../utils/errors.js';
import { listingImages } from '../../utils/image-store.js';
import { announceBack } from './food-requests.service.js';
import { LISTING_FROM, LISTING_SELECT, toOwnListing } from './listings.repository.js';

const MAX_IMAGES = 5;

const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);

/** Rules that hold for every saved listing. */
function checkSchedule({ preparationDate, deliveryDate, deliveryTime, orderDeadline, offersDelivery, offersPickup }) {
  if (!offersDelivery && !offersPickup) {
    throw invalid('offersDelivery', 'Choose delivery, pickup or both.');
  }
  if (preparationDate > deliveryDate) {
    throw invalid('deliveryDate', 'Delivery cannot be before the preparation date.');
  }
  if (indiaDate(orderDeadline) > preparationDate) {
    throw invalid('orderDeadline', 'Orders must close by the end of the preparation date.');
  }
  if (deliveryTime && indiaMoment(deliveryDate, deliveryTime) <= orderDeadline) {
    throw invalid('deliveryTime', 'The delivery time must be after orders close.');
  }
}

/** Extra rules for food that customers can order. */
function checkStillAhead({ deliveryDate, orderDeadline }) {
  if (orderDeadline <= new Date()) {
    throw invalid('orderDeadline', 'The order deadline must be in the future.');
  }
  if (deliveryDate < indiaDate()) {
    throw invalid('deliveryDate', 'Delivery must be today or later.');
  }
}

async function checkCategory(db, categoryId) {
  if (!categoryId) return;
  const { rowCount } = await db.query('SELECT 1 FROM categories WHERE id = $1', [categoryId]);
  if (!rowCount) throw invalid('categoryId', 'Choose a category from the list.');
}

const fieldsOf = (row) => ({
  title: row.title,
  description: row.description,
  foodType: row.food_type,
  categoryId: row.category_id,
  offersDelivery: row.offers_delivery,
  offersPickup: row.offers_pickup,
  pricePaise: row.price_paise,
  quantity: row.quantity_total,
  preparationDate: row.preparation_date,
  deliveryDate: row.delivery_date,
  deliveryTime: hhmm(row.delivery_time),
  orderDeadline: row.order_deadline,
});

/** Locks the listing until the transaction ends, so orders and edits cannot collide. */
async function lockOwn(client, sellerId, id) {
  const { rows } = await client.query(
    'SELECT * FROM listings WHERE id = $1 AND seller_id = $2 FOR UPDATE',
    [id, sellerId],
  );
  if (!rows[0]) throw notFound('Listing not found.');
  if (rows[0].status === 'REMOVED') {
    throw forbidden('This listing was removed by the admin.', 'LISTING_REMOVED');
  }
  return rows[0];
}

const countImages = async (client, id) => {
  const { rows } = await client.query(
    'SELECT count(*)::int AS total FROM listing_images WHERE listing_id = $1',
    [id],
  );
  return rows[0].total;
};

const setStatus = (client, id, status) =>
  client.query('UPDATE listings SET status = $2, updated_at = now() WHERE id = $1', [id, status]);

export async function getOwnListing(sellerId, id) {
  const { rows } = await query(
    `${LISTING_SELECT} ${LISTING_FROM} WHERE l.id = $1 AND l.seller_id = $2`,
    [id, sellerId],
  );
  if (!rows[0]) throw notFound('Listing not found.');
  return toOwnListing(rows[0]);
}

export async function listOwnListings(sellerId, { status, page, pageSize }) {
  // Offers made for bulk requests are not the seller's menu. They live with the requests.
  const where = "WHERE l.seller_id = $1 AND l.status <> 'BULK' AND ($2::listing_status IS NULL OR l.status = $2)";
  const values = [sellerId, status ?? null];
  const [listings, count] = await Promise.all([
    query(
      `${LISTING_SELECT} ${LISTING_FROM} ${where} ORDER BY l.created_at DESC, l.id LIMIT $3 OFFSET $4`,
      [...values, pageSize, (page - 1) * pageSize],
    ),
    query(`SELECT count(*)::int AS total FROM listings l ${where}`, values),
  ]);
  return { listings: listings.rows.map(toOwnListing), page, pageSize, total: count.rows[0].total };
}

export async function createListing(sellerId, { offersDelivery = true, offersPickup = false, copiedFromId, ...rest }) {
  const input = { ...rest, offersDelivery, offersPickup };
  // Only the seller's own food. Anything else is ignored rather than refused.
  const { rows: source } = copiedFromId
    ? await query('SELECT id FROM listings WHERE id = $1 AND seller_id = $2', [copiedFromId, sellerId])
    : { rows: [] };
  const { rowCount } = await query('SELECT 1 FROM seller_profiles WHERE user_id = $1', [sellerId]);
  if (!rowCount) {
    throw forbidden('Set up your seller profile first.', 'SELLER_PROFILE_REQUIRED');
  }
  checkSchedule(input);
  await checkCategory(pool, input.categoryId);
  const { rows } = await query(
    `INSERT INTO listings (seller_id, title, description, food_type, price_paise, quantity_total,
       quantity_available, preparation_date, delivery_date, order_deadline, category_id,
       offers_delivery, offers_pickup, copied_from, delivery_time)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [
      sellerId, input.title, input.description, input.foodType, input.pricePaise, input.quantity,
      input.preparationDate, input.deliveryDate, input.orderDeadline, input.categoryId,
      input.offersDelivery, input.offersPickup, source[0]?.id ?? null, input.deliveryTime,
    ],
  );
  return getOwnListing(sellerId, rows[0].id);
}

export async function updateListing(sellerId, id, changes) {
  await withTransaction(async (client) => {
    const row = await lockOwn(client, sellerId, id);
    const current = fieldsOf(row);
    const next = { ...current, ...changes };
    const changed = (field) => String(next[field]) !== String(current[field]);

    const ordered = row.quantity_total - row.quantity_available;
    if (ordered > 0 && ['foodType', 'preparationDate', 'deliveryDate', 'deliveryTime'].some(changed)) {
      throw conflict(
        'Customers have already ordered, so the food type, dates and delivery time cannot change.',
        'LISTING_HAS_ORDERS',
      );
    }
    if (next.quantity < ordered) {
      throw invalid('quantity', `${ordered} already ordered. The quantity cannot be lower.`);
    }

    checkSchedule(next);
    if (changed('categoryId')) await checkCategory(client, next.categoryId);
    const rescheduled = next.orderDeadline.getTime() !== current.orderDeadline.getTime()
      || changed('deliveryDate');
    if (row.status === 'PUBLISHED' && rescheduled) checkStillAhead(next);

    await client.query(
      `UPDATE listings SET title = $2, description = $3, food_type = $4, price_paise = $5,
         quantity_total = $6, quantity_available = $7, preparation_date = $8, delivery_date = $9,
         order_deadline = $10, category_id = $11, offers_delivery = $12, offers_pickup = $13, delivery_time = $14, updated_at = now()
       WHERE id = $1`,
      [
        id, next.title, next.description, next.foodType, next.pricePaise, next.quantity,
        next.quantity - ordered, next.preparationDate, next.deliveryDate, next.orderDeadline,
        next.categoryId, next.offersDelivery, next.offersPickup, next.deliveryTime,
      ],
    );
    // More portions or a later deadline can make sold-out food orderable again.
    const isOpen = (deadline, available) => deadline > new Date() && available > 0;
    if (row.status === 'PUBLISHED' && !isOpen(row.order_deadline, row.quantity_available)
      && isOpen(next.orderDeadline, next.quantity - ordered)) {
      await announceBack(client, { ...row, title: next.title, delivery_date: next.deliveryDate });
    }
  });
  return getOwnListing(sellerId, id);
}

/** Publishes a draft or reopens a closed listing. */
export async function publishListing(sellerId, id) {
  await withTransaction(async (client) => {
    const row = await lockOwn(client, sellerId, id);
    if (row.status === 'PUBLISHED') return;
    checkStillAhead(fieldsOf(row));
    if (!(await countImages(client, id))) {
      throw invalid('images', 'Add at least one photo before publishing.');
    }
    await setStatus(client, id, 'PUBLISHED');
    await announceBack(client, row);
  });
  return getOwnListing(sellerId, id);
}

/** Stops new orders. Orders already placed continue. */
export async function closeListing(sellerId, id) {
  await withTransaction(async (client) => {
    const row = await lockOwn(client, sellerId, id);
    if (row.status === 'DRAFT') throw conflict('A draft is not published yet.', 'NOT_PUBLISHED');
    await setStatus(client, id, 'CLOSED');
  });
  return getOwnListing(sellerId, id);
}

export async function deleteListing(sellerId, id) {
  const keys = await withTransaction(async (client) => {
    const row = await lockOwn(client, sellerId, id);
    if (row.status !== 'DRAFT') {
      throw conflict('Only drafts can be deleted. Close this listing instead.', 'NOT_A_DRAFT');
    }
    const { rows } = await client.query(
      'SELECT file_key FROM listing_images WHERE listing_id = $1',
      [id],
    );
    await client.query('DELETE FROM listings WHERE id = $1', [id]);
    return rows.map((image) => image.file_key);
  });
  await listingImages.remove(keys);
}

export async function addImage(sellerId, id, buffer) {
  const key = await listingImages.save(buffer);
  try {
    await withTransaction(async (client) => {
      await lockOwn(client, sellerId, id);
      if ((await countImages(client, id)) >= MAX_IMAGES) {
        throw conflict(`A listing can have at most ${MAX_IMAGES} photos.`, 'TOO_MANY_IMAGES');
      }
      await client.query(
        `INSERT INTO listing_images (listing_id, file_key, position)
         SELECT $1, $2, COALESCE(max(position) + 1, 0) FROM listing_images WHERE listing_id = $1`,
        [id, key],
      );
    });
  } catch (error) {
    await listingImages.remove([key]);
    throw error;
  }
  return getOwnListing(sellerId, id);
}

export async function removeImage(sellerId, id, imageId) {
  const key = await withTransaction(async (client) => {
    const row = await lockOwn(client, sellerId, id);
    const { rows } = await client.query(
      'DELETE FROM listing_images WHERE id = $1 AND listing_id = $2 RETURNING file_key',
      [imageId, id],
    );
    if (!rows[0]) throw notFound('Photo not found.');
    if (row.status === 'PUBLISHED' && !(await countImages(client, id))) {
      throw conflict('A published listing needs at least one photo.', 'LAST_IMAGE');
    }
    return rows[0].file_key;
  });
  await listingImages.remove([key]);
  return getOwnListing(sellerId, id);
}

/** The first image is the cover. `imageIds` must name every image exactly once. */
export async function orderImages(sellerId, id, imageIds) {
  await withTransaction(async (client) => {
    await lockOwn(client, sellerId, id);
    const { rows } = await client.query('SELECT id FROM listing_images WHERE listing_id = $1', [id]);
    const wanted = new Set(imageIds);
    const complete = wanted.size === imageIds.length
      && rows.length === imageIds.length
      && rows.every((image) => wanted.has(image.id));
    if (!complete) throw invalid('imageIds', 'List every photo of this food exactly once.');
    await client.query(
      `UPDATE listing_images i SET position = o.position
       FROM unnest($1::uuid[]) WITH ORDINALITY AS o (id, position) WHERE i.id = o.id`,
      [imageIds],
    );
  });
  return getOwnListing(sellerId, id);
}
