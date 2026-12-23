import { z } from 'zod';

export const id = z.uuid('Invalid id.');
export const idParams = z.object({ id });

export const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code.');

/** An Indian mobile number, reduced to its 10 digits. */
export const phone = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.'));

/** Spread into a query schema to accept `page` and `pageSize`. */
export const paging = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
