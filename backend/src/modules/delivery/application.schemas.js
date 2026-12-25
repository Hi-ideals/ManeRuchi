import { z } from 'zod';
import { pincode } from '../../utils/schemas.js';

export const DOCUMENT_KINDS = ['PHOTO', 'AADHAAR_FRONT', 'LICENCE'];
export const documentParams = z.object({ kind: z.enum(DOCUMENT_KINDS) });

const MIN_AGE = 18;
const yearsSince = (day) => {
  const born = new Date(`${day}T00:00:00Z`);
  const now = new Date();
  let years = now.getUTCFullYear() - born.getUTCFullYear();
  const birthdayPassed = now.getUTCMonth() > born.getUTCMonth()
    || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() >= born.getUTCDate());
  if (!birthdayPassed) years -= 1;
  return years;
};
const plainCode = (value) => value.replace(/[\s-]/g, '').toUpperCase();

/** The details of the approval form. The documents are uploaded one by one. */
export const applicationBody = z
  .object({
    address: z.string().trim().min(10, 'Enter your full home address.').max(300),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter your date of birth.')
      .refine((day) => !Number.isNaN(Date.parse(day)), 'Enter your date of birth.')
      .refine((day) => yearsSince(day) >= MIN_AGE, `You must be at least ${MIN_AGE} years old.`)
      .refine((day) => yearsSince(day) <= 80, 'Check your date of birth.'),
    vehicleType: z.enum(['BICYCLE', 'SCOOTER', 'MOTORCYCLE', 'CAR']),
    vehicleNumber: z
      .string()
      .transform(plainCode)
      .pipe(z.string().regex(/^[A-Z0-9]{5,12}$/, 'Enter a valid vehicle number.'))
      .optional(),
    licenceNumber: z
      .string()
      .transform(plainCode)
      .pipe(z.string().regex(/^[A-Z]{2}[A-Z0-9]{8,18}$/, 'Enter your driving licence number, like KA0120190001234.'))
      .optional(),
    aadhaarLast4: z.string().trim().regex(/^\d{4}$/, 'Enter the last 4 digits of your Aadhaar.'),
    pincode,
  })
  .refine((data) => data.vehicleType === 'BICYCLE' || data.vehicleNumber, {
    path: ['vehicleNumber'],
    message: 'Enter the vehicle number.',
  })
  .refine((data) => data.vehicleType === 'BICYCLE' || data.licenceNumber, {
    path: ['licenceNumber'],
    message: 'Enter your driving licence number.',
  });
