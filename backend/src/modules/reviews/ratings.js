/** Stars for a dish: the kitchen's food of the same name, so food put on sale again keeps them. */
export const DISH_RATING = (listing) => `(
  SELECT json_build_object('average', round(avg(rv.rating), 1), 'count', count(*))
  FROM reviews rv WHERE rv.seller_id = ${listing}.seller_id AND lower(rv.title) = lower(${listing}.title))`;

/** Stars for a whole kitchen. */
export const KITCHEN_RATING = (sellerId) => `(
  SELECT json_build_object('average', round(avg(rv.rating), 1), 'count', count(*))
  FROM reviews rv WHERE rv.seller_id = ${sellerId})`;

/** `{ average, count }`, with a null average when nobody has rated yet. */
export const toRating = (rating) => ({
  average: rating?.average == null ? null : Number(rating.average),
  count: Number(rating?.count ?? 0),
});
