import { hhmm } from '../../utils/dates.js';
import { listingImages } from '../../utils/image-store.js';
import { DISH_RATING, toRating } from '../reviews/ratings.js';

/** One row per listing, with its seller and its images in display order. */
export const LISTING_SELECT = `
  SELECT l.*, s.kitchen_name, s.city,
    -- A bulk offer is orderable too; only its own customer is ever shown one.
    (l.status IN ('PUBLISHED', 'BULK') AND u.status = 'ACTIVE'
      AND l.order_deadline > now() AND l.quantity_available > 0) AS is_orderable,
    COALESCE((
      SELECT json_agg(json_build_object('id', i.id, 'key', i.file_key) ORDER BY i.position)
      FROM listing_images i WHERE i.listing_id = l.id
    ), '[]') AS images,
    (SELECT count(*)::int FROM food_requests r WHERE r.listing_id = l.id) AS want_count,
    ${DISH_RATING('l')} AS rating`;

export const LISTING_FROM = `
  FROM listings l
  JOIN seller_profiles s ON s.user_id = l.seller_id
  JOIN users u ON u.id = l.seller_id`;

export const toPublicListing = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  foodType: row.food_type,
  categoryId: row.category_id,
  offersDelivery: row.offers_delivery,
  offersPickup: row.offers_pickup,
  // How many customers asked for it again.
  wantCount: row.want_count,
  // Stars from customers, for this dish across every day it was sold.
  rating: toRating(row.rating),
  pricePaise: row.price_paise,
  quantityAvailable: row.quantity_available,
  preparationDate: row.preparation_date,
  deliveryDate: row.delivery_date,
  deliveryTime: hhmm(row.delivery_time),
  orderDeadline: row.order_deadline,
  isOrderable: row.is_orderable,
  images: row.images.map(({ id, key }) => ({ id, ...listingImages.urls(key) })),
  seller: { id: row.seller_id, kitchenName: row.kitchen_name, city: row.city },
});

export const toOwnListing = (row) => ({
  ...toPublicListing(row),
  status: row.status,
  removalReason: row.removal_reason,
  quantityTotal: row.quantity_total,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
