import { z } from 'zod';

export const SELLER_DOCUMENTS = ['PHOTO', 'AADHAAR_FRONT'];
export const sellerDocumentParams = z.object({ kind: z.enum(SELLER_DOCUMENTS) });

const MIN_AGE = 18;
const yearsSince = (day) => {
  const born = new Date(`${day}T00:00:00Z`);
  const now = new Date();
  const birthdayPassed = now.getUTCMonth() > born.getUTCMonth()
    || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() >= born.getUTCDate());
  return now.getUTCFullYear() - born.getUTCFullYear() - (birthdayPassed ? 0 : 1);
};

/** The details of the seller approval form. The two photos are uploaded one by one. */
export const sellerApplicationBody = z.object({
  address: z.string().trim().min(10, 'Enter your full home address.').max(300),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter your date of birth.')
    .refine((day) => !Number.isNaN(Date.parse(day)), 'Enter your date of birth.')
    .refine((day) => yearsSince(day) >= MIN_AGE, `You must be at least ${MIN_AGE} years old.`)
    .refine((day) => yearsSince(day) <= 100, 'Check your date of birth.'),
  aadhaarLast4: z.string().trim().regex(/^\d{4}$/, 'Enter the last 4 digits of your Aadhaar.'),
});
