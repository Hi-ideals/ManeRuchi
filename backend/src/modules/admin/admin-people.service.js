import { query, withTransaction } from '../../config/db.js';
import { conflict, notFound } from '../../utils/errors.js';
import { listingImages } from '../../utils/image-store.js';
import { listQuery, searchFilter } from '../../utils/list-query.js';
import { notify } from '../notifications/notifications.service.js';

const SELLER_STATUS = `CASE WHEN a.user_id IS NULL OR (a.approval_status = 'PENDING' AND a.submitted_at IS NULL)
  THEN NULL ELSE a.approval_status::text END`;

export async function listUsers({ q, role, status, sellersOnly, sellerStatus, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `u.id, u.full_name AS "fullName", u.email, u.phone, u.role, u.status,
      s.kitchen_name AS "kitchenName", s.city, u.created_at AS "createdAt", u.deleted_at AS "deletedAt",
      ${SELLER_STATUS} AS "sellerStatus"`,
    from: 'users u LEFT JOIN seller_profiles s ON s.user_id = u.id LEFT JOIN seller_applications a ON a.user_id = u.id',
    filters: [
      searchFilter(q, ['u.full_name', 'u.email', 'u.phone', 's.kitchen_name']),
      [role, (p) => `u.role = ${p}`],
      [status, (p) => `u.status = ${p}`],
      [sellersOnly || undefined, (p) => `(s.user_id IS NOT NULL) = ${p}`],
      [sellerStatus, (p) => `${SELLER_STATUS} = ${p}`],
    ],
    orderBy: 'u.created_at DESC, u.id',
    page,
    pageSize,
  });
  return { users: rows, ...paging };
}

export async function getUser(id) {
  const { rows } = await query(
    `SELECT u.id, u.full_name AS "fullName", u.email, u.phone, u.role, u.status,
       u.created_at AS "createdAt", u.deleted_at AS "deletedAt",
       (SELECT ${SELLER_STATUS} FROM seller_applications a WHERE a.user_id = u.id) AS "sellerStatus",
       CASE WHEN s.user_id IS NOT NULL THEN json_build_object(
         'kitchenName', s.kitchen_name, 'description', s.description,
         'pickupAddress', s.pickup_address, 'city', s.city, 'pincode', s.pincode) END AS seller,
       CASE WHEN p.user_id IS NOT NULL THEN json_build_object(
         'vehicleType', p.vehicle_type, 'vehicleNumber', p.vehicle_number, 'pincode', p.pincode,
         'approvalStatus', p.approval_status, 'isOnline', p.is_online,
         'applicationStatus', CASE WHEN p.approval_status = 'PENDING' AND p.submitted_at IS NULL THEN 'NOT_SUBMITTED'
           ELSE p.approval_status::text END) END AS partner,
       (SELECT json_build_object('count', count(*), 'totalPaise', COALESCE(sum(total_paise), 0))
        FROM orders WHERE customer_id = u.id AND paid_at IS NOT NULL AND status <> 'CANCELLED'
       ) AS purchases,
       (SELECT json_build_object('count', count(*),
          'foodPaise', COALESCE(sum(quantity * unit_price_paise), 0))
        FROM orders WHERE seller_id = u.id AND paid_at IS NOT NULL AND status <> 'CANCELLED'
       ) AS sales,
       (SELECT count(*) FROM deliveries WHERE partner_id = u.id AND status = 'DELIVERED'
       ) AS "deliveriesCompleted",
       (SELECT COALESCE(sum(net_paise), 0) FROM earnings
        WHERE user_id = u.id AND payout_id IS NULL) AS "duePaise"
     FROM users u
     LEFT JOIN seller_profiles s ON s.user_id = u.id
     LEFT JOIN delivery_partners p ON p.user_id = u.id
     WHERE u.id = $1`,
    [id],
  );
  if (!rows[0]) throw notFound('Account not found.');
  return rows[0];
}

export async function listPartners({ q, status, online, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `u.id, u.full_name AS "fullName", u.email, u.phone, u.status,
      p.vehicle_type AS "vehicleType", p.vehicle_number AS "vehicleNumber", p.pincode,
      p.approval_status AS "approvalStatus", p.rejection_reason AS "rejectionReason",
      CASE WHEN p.approval_status = 'PENDING' AND p.submitted_at IS NULL THEN 'NOT_SUBMITTED'
           ELSE p.approval_status::text END AS "applicationStatus", p.submitted_at AS "submittedAt",
      p.is_online AS "isOnline", p.created_at AS "createdAt",
      (SELECT count(*) FROM deliveries d
       WHERE d.partner_id = u.id AND d.status IN ('ACCEPTED', 'PICKED_UP')) AS "activeDeliveries"`,
    from: 'delivery_partners p JOIN users u ON u.id = p.user_id',
    filters: [
      searchFilter(q, ['u.full_name', 'u.phone', 'p.pincode']),
      // Waiting means a sent form. A partner who has not sent one yet is "not sent".
      [status, (p) => `(CASE WHEN p.approval_status = 'PENDING' AND p.submitted_at IS NULL THEN 'NOT_SUBMITTED'
        ELSE p.approval_status::text END) = ${p}`],
      [online, (p) => `p.is_online = ${p}`],
    ],
    orderBy: 'p.created_at DESC, u.id',
    page,
    pageSize,
  });
  return { partners: rows, ...paging };
}

export async function listListings({ q, status, sellerId, page, pageSize }) {
  const { rows, ...paging } = await listQuery({
    select: `l.id, l.title, l.food_type AS "foodType", l.price_paise AS "pricePaise",
      l.quantity_total AS "quantityTotal", l.quantity_available AS "quantityAvailable",
      l.delivery_date AS "deliveryDate", to_char(l.delivery_time, 'HH24:MI') AS "deliveryTime", l.order_deadline AS "orderDeadline", l.status,
      l.removal_reason AS "removalReason", l.seller_id AS "sellerId",
      s.kitchen_name AS "kitchenName", s.city, l.created_at AS "createdAt",
      (SELECT i.file_key FROM listing_images i
       WHERE i.listing_id = l.id ORDER BY i.position LIMIT 1) AS image_key`,
    // Offers made for bulk requests are not on any menu, so they are left out.
    from: "listings l JOIN seller_profiles s ON s.user_id = l.seller_id AND l.status <> 'BULK'",
    filters: [
      searchFilter(q, ['l.title', 's.kitchen_name']),
      [status, (p) => `l.status = ${p}`],
      [sellerId, (p) => `l.seller_id = ${p}`],
    ],
    orderBy: 'l.created_at DESC, l.id',
    page,
    pageSize,
  });
  return {
    listings: rows.map(({ image_key: key, ...listing }) => ({
      ...listing,
      thumbUrl: key && listingImages.urls(key).thumbUrl,
    })),
    ...paging,
  };
}

async function lockListing(client, id) {
  const { rows } = await client.query('SELECT * FROM listings WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw notFound('Listing not found.');
  return rows[0];
}

/** Takes food off the site. Orders already placed continue unless they are cancelled. */
export const removeListing = (id, reason) =>
  withTransaction(async (client) => {
    const listing = await lockListing(client, id);
    if (listing.status === 'REMOVED') throw conflict('This listing is already removed.');
    await client.query(
      "UPDATE listings SET status = 'REMOVED', removal_reason = $2, updated_at = now() WHERE id = $1",
      [id, reason],
    );
    await notify(client, [listing.seller_id], {
      type: 'LISTING_REMOVED',
      title: 'Your listing was removed',
      body: `${listing.title}: ${reason}`,
    });
    return { id, status: 'REMOVED' };
  });

/** Gives a removed listing back to its seller, who can correct and publish it again. */
export const restoreListing = (id) =>
  withTransaction(async (client) => {
    const listing = await lockListing(client, id);
    if (listing.status !== 'REMOVED') throw conflict('This listing is not removed.');
    await client.query(
      "UPDATE listings SET status = 'CLOSED', removal_reason = NULL, updated_at = now() WHERE id = $1",
      [id],
    );
    await notify(client, [listing.seller_id], {
      type: 'LISTING_RESTORED',
      title: 'Your listing was restored',
      body: `You can publish ${listing.title} again.`,
    });
    return { id, status: 'CLOSED' };
  });
