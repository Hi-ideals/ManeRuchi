import { z } from 'zod';
import { id, paging } from '../../utils/schemas.js';

const status = z.enum([
  'PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED',
  'EXPIRED',
]);
const quantity = z.number().int().min(1).max(1000);

const fulfilment = z.enum(['DELIVERY', 'PICKUP']).default('DELIVERY');

export const quoteBody = z.object({ listingId: id, quantity, fulfilment, addressId: id.optional() });

export const placeOrderBody = z.object({
  listingId: id,
  quantity,
  fulfilment,
  // Only for delivery. Pickup orders need no address.
  addressId: id.optional(),
  // The total the customer saw. Only compared with the backend's own calculation.
  expectedTotalPaise: z.number().int().positive(),
}).refine((order) => order.fulfilment === 'PICKUP' || order.addressId, {
  path: ['addressId'],
  message: 'Choose a delivery address.',
});

export const placeOrderHeaders = z.object({
  'idempotency-key': z.uuid('Send a new UUID for each checkout.'),
});

export const verifyPaymentBody = z.object({
  razorpayPaymentId: z.string().min(1).max(100),
  razorpaySignature: z.string().min(1).max(200),
});

export const listOrdersQuery = z.object({ status: status.optional(), ...paging });
export const sellerOrdersQuery = listOrdersQuery.extend({ listingId: id.optional() });
export const handOverBody = z.object({ code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.') });
export const sellerStatusBody = z.object({ status: z.enum(['PREPARING', 'READY']) });
