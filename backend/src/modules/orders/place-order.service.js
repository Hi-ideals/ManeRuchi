import { randomInt } from 'node:crypto';
import { pool, withTransaction } from '../../config/db.js';
import { AppError, conflict, notFound } from '../../utils/errors.js';
import { getAddress } from '../addresses/addresses.service.js';
import { getSettings } from '../settings/settings.service.js';
import { logNewOrder } from './order-status.js';

// Stops one account from holding a seller's stock without paying.
const MAX_UNPAID_ORDERS = 5;

/** The only place where an order's price is calculated. */
/** Pickup has no delivery charge. */
const calculatePrice = (unitPricePaise, quantity, settings, fulfilment) => {
  const foodTotalPaise = unitPricePaise * quantity;
  const deliveryChargePaise = fulfilment === 'PICKUP' ? 0 : settings.deliveryChargePaise;
  return {
    fulfilment,
    unitPricePaise,
    quantity,
    foodTotalPaise,
    deliveryChargePaise,
    totalPaise: foodTotalPaise + deliveryChargePaise,
  };
};

function checkFulfilment(listing, fulfilment) {
  const offered = fulfilment === 'PICKUP' ? listing.offers_pickup : listing.offers_delivery;
  if (!offered) {
    throw conflict(
      fulfilment === 'PICKUP' ? 'This food cannot be picked up.' : 'This food is not delivered. Pick it up instead.',
      'FULFILMENT_NOT_OFFERED',
    );
  }
}

/** The platform's share of the food total. The delivery charge carries no commission. */
const calculateCommission = (foodTotalPaise, settings) =>
  Math.round((foodTotalPaise * settings.commissionBps) / 10_000);

/** Throws the reason, if any, why this customer cannot order this much of this food. */
async function checkOrderable(db, customerId, listingId, quantity) {
  const { rows } = await db.query(
    `SELECT l.price_paise, l.quantity_available, l.seller_id, s.pincode, l.offers_delivery, l.offers_pickup,
            u.status = 'ACTIVE' AND (l.status = 'PUBLISHED' OR (l.status = 'BULK' AND EXISTS (
              -- A kitchen's offer for a bulk request: only for the customer who asked.
              SELECT 1 FROM bulk_requests b WHERE b.offer_listing_id = l.id AND b.customer_id = $2 AND b.status = 'ACCEPTED'
            ))) AS is_public,
            l.order_deadline > clock_timestamp() AS is_open
     FROM listings l
     JOIN seller_profiles s ON s.user_id = l.seller_id
     JOIN users u ON u.id = l.seller_id
     WHERE l.id = $1`,
    [listingId, customerId],
  );
  const listing = rows[0];
  if (!listing?.is_public) throw notFound('This food is not available.');
  if (listing.seller_id === customerId) {
    throw conflict('You cannot order your own food.', 'OWN_LISTING');
  }
  if (!listing.is_open) throw conflict('Orders for this food have closed.', 'ORDERS_CLOSED');
  if (listing.quantity_available < quantity) {
    const left = listing.quantity_available;
    throw conflict(left ? `Only ${left} left.` : 'This food is sold out.', 'NOT_ENOUGH_STOCK');
  }
  return listing;
}

function checkDeliveryArea(sellerPincode, address, settings) {
  if (settings.samePinAreaOnly && sellerPincode.slice(0, 3) !== address.pincode.slice(0, 3)) {
    throw conflict('This kitchen does not deliver to that address.', 'OUTSIDE_DELIVERY_AREA');
  }
}

export async function quoteOrder(customerId, { listingId, quantity, fulfilment, addressId }) {
  const listing = await checkOrderable(pool, customerId, listingId, quantity);
  checkFulfilment(listing, fulfilment);
  const settings = await getSettings(pool);
  if (fulfilment === 'DELIVERY' && addressId) {
    checkDeliveryArea(listing.pincode, await getAddress(pool, customerId, addressId), settings);
  }
  return calculatePrice(listing.price_paise, quantity, settings, fulfilment);
}

/** Takes the stock in one statement, so simultaneous orders can never oversell. */
async function reserveStock(client, listingId, quantity) {
  const { rows } = await client.query(
    `UPDATE listings SET quantity_available = quantity_available - $2
     WHERE id = $1 AND status IN ('PUBLISHED', 'BULK') AND quantity_available >= $2
       AND order_deadline > clock_timestamp()
     RETURNING *`,
    [listingId, quantity],
  );
  return rows[0];
}

/** Returns `{ id, created }`. `created` is false when the same checkout was sent again. */
export const placeOrder = (customerId, idempotencyKey, input) =>
  withTransaction(async (client) => {
    const { listingId, quantity, fulfilment, addressId, expectedTotalPaise } = input;
    // One checkout at a time per customer, so a double click cannot run twice in parallel.
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE', [customerId]);

    const { rows: earlier } = await client.query(
      'SELECT id, listing_id, quantity FROM orders WHERE customer_id = $1 AND idempotency_key = $2',
      [customerId, idempotencyKey],
    );
    if (earlier[0]) {
      if (earlier[0].listing_id !== listingId || earlier[0].quantity !== quantity) {
        throw conflict('This checkout was already used for another order.', 'IDEMPOTENCY_KEY_REUSED');
      }
      return { id: earlier[0].id, created: false };
    }

    const { rows: unpaid } = await client.query(
      `SELECT count(*)::int AS total FROM orders
       WHERE customer_id = $1 AND status = 'PENDING_PAYMENT'`,
      [customerId],
    );
    if (unpaid[0].total >= MAX_UNPAID_ORDERS) {
      throw conflict('Pay for or cancel your unpaid orders first.', 'TOO_MANY_UNPAID_ORDERS');
    }

    const orderable = await checkOrderable(client, customerId, listingId, quantity);
    checkFulfilment(orderable, fulfilment);
    const settings = await getSettings(client);
    let deliveryAddress = null;
    if (fulfilment === 'DELIVERY') {
      const address = await getAddress(client, customerId, addressId);
      checkDeliveryArea(orderable.pincode, address, settings);
      // The order keeps its own copy. The saved address's label and settings are not part of it.
      const { id, label, isDefault, ...copy } = address;
      deliveryAddress = copy;
    }

    const listing = await reserveStock(client, listingId, quantity);
    if (!listing) {
      // Someone else was faster. This reports the current reason.
      await checkOrderable(client, customerId, listingId, quantity);
      throw conflict('Please try again.', 'NOT_ENOUGH_STOCK');
    }

    const price = calculatePrice(listing.price_paise, quantity, settings, fulfilment);
    if (price.totalPaise !== expectedTotalPaise) {
      throw new AppError(409, 'PRICE_CHANGED', 'The price has changed. Please check it again.', price);
    }

    const { rows } = await client.query(
      `INSERT INTO orders (customer_id, seller_id, listing_id, idempotency_key, title, food_type,
         preparation_date, delivery_date, delivery_address, quantity, unit_price_paise,
         delivery_charge_paise, total_paise, commission_paise, reserved_until, fulfilment, pickup_code,
         delivery_time)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
         $14, now() + make_interval(mins => $15), $16, $17, $18)
       RETURNING *`,
      [
        customerId, listing.seller_id, listingId, idempotencyKey, listing.title, listing.food_type,
        listing.preparation_date, listing.delivery_date, deliveryAddress, quantity,
        price.unitPricePaise, price.deliveryChargePaise, price.totalPaise,
        calculateCommission(price.foodTotalPaise, settings), settings.reservationMinutes,
        fulfilment, fulfilment === 'PICKUP' ? String(randomInt(10_000)).padStart(4, '0') : null,
        listing.delivery_time,
      ],
    );
    await logNewOrder(client, rows[0]);
    return { id: rows[0].id, created: true };
  });
