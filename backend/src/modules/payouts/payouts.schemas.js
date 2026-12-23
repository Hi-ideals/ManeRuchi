import { z } from 'zod';
import { id, paging } from '../../utils/schemas.js';

const compact = (value) => value.replace(/[\s-]/g, '').toUpperCase();

export const payoutAccountBody = z
  .object({
    currentPassword: z.string().min(1, 'Enter your password.').max(200),
    holderName: z.string().trim().min(2, 'Enter the name on the account.').max(100),
    accountNumber: z
      .string()
      .transform(compact)
      .pipe(z.string().regex(/^\d{9,18}$/, 'Enter a valid account number.'))
      .optional(),
    ifsc: z
      .string()
      .transform(compact)
      .pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code.'))
      .optional(),
    upiId: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/, 'Enter a valid UPI ID.')
      .optional(),
  })
  .refine((data) => data.ifsc || !data.accountNumber, {
    path: ['ifsc'],
    message: 'Enter the IFSC code.',
  })
  .refine((data) => data.accountNumber || !data.ifsc, {
    path: ['accountNumber'],
    message: 'Enter the account number.',
  })
  .refine((data) => data.accountNumber || data.ifsc || data.upiId, {
    path: ['upiId'],
    message: 'Enter a bank account or a UPI ID.',
  });

export const pageQuery = z.object({ ...paging });

export const payoutsQuery = z.object({ userId: id.optional(), ...paging });

export const recordPayoutBody = z.object({
  userId: id,
  // The earnings this transfer covers, and their total, exactly as the due list showed them.
  earningIds: z.array(id).min(1).max(1000),
  amountPaise: z.number().int().positive(),
  method: z.enum(['BANK', 'UPI']),
  reference: z.string().trim().min(4, 'Enter the transaction number.').max(100),
  note: z.string().trim().max(500).default(''),
});
