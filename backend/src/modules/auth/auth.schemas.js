import { z } from 'zod';
import { phone } from '../../utils/schemas.js';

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

/** As simple as any account. The vehicle and documents come later, in the approval form. */
export const registerDeliverySchema = registerUserSchema;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword,
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[\w-]{40,60}$/, 'This link is not complete. Open it again from the email.'),
  password: newPassword,
});
