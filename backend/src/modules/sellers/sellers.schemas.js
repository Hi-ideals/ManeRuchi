import { z } from 'zod';
import { paging, pincode } from '../../utils/schemas.js';

export const sellerProfileBody = z.object({
  kitchenName: z.string().trim().min(2, 'Enter a kitchen name.').max(80),
  description: z.string().trim().max(1000).default(''),
  pickupAddress: z.string().trim().min(10, 'Enter the full pickup address.').max(300),
  city: z.string().trim().min(2, 'Enter a city.').max(60),
  pincode,
});

export const kitchensQuery = z.object({
  q: z.string().trim().max(100).optional(),
  deliverTo: pincode.optional(),
  ...paging,
});
