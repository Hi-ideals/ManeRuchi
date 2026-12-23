import { z } from 'zod';
import { phone, pincode } from '../../utils/schemas.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email.'));

const newPassword = z
  .string()
  .min(8, 'Use at least 8 characters.')
  // bcrypt silently ignores everything after 72 bytes.
  .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long.')
  .refine((value) => /\p{L}/u.test(value) && /\d/.test(value), 'Use both letters and numbers.');

export const registerUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
  email,
  phone,
  password: newPassword,
});

export const registerDeliverySchema = registerUserSchema
  .extend({
    vehicleType: z.enum(['BICYCLE', 'SCOOTER', 'MOTORCYCLE', 'CAR']),
    vehicleNumber: z
      .string()
      .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{5,12}$/, 'Enter a valid vehicle number.'))
      .optional(),
    pincode,
  })
  .refine((data) => data.vehicleType === 'BICYCLE' || data.vehicleNumber, {
    path: ['vehicleNumber'],
    message: 'Enter the vehicle number.',
  });

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword,
});
