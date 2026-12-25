import { z } from 'zod';
import { id } from '../../utils/schemas.js';

export const MIN_PLATES = 5;
export const MAX_PLATES = 500;
const day = z.iso.date('Choose a day.');

export const bulkRequestBody = z.object({
  sellerId: id,
  listingId: id.optional(),
  title: z.string().trim().min(2, 'Say which food you want.').max(80),
  quantity: z.number().int()
    .min(MIN_PLATES, `A bulk order is at least ${MIN_PLATES} plates.`)
    .max(MAX_PLATES, `Ask for at most ${MAX_PLATES} plates.`),
  deliveryDate: day,
  fulfilment: z.enum(['DELIVERY', 'PICKUP']),
  note: z.string().trim().max(500).default(''),
});

export const acceptBody = z.object({
  unitPricePaise: z.number().int().min(100, 'The price is at least ₹1.').max(1_000_000, 'Check the price.'),
  message: z.string().trim().max(300).default(''),
});

export const declineBody = z.object({ reason: z.string().trim().max(300).default('') });
