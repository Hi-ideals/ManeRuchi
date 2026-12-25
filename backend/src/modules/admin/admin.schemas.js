import { z } from 'zod';
import { id, paging } from '../../utils/schemas.js';

const q = z.string().trim().max(100).optional();
const flag = z.enum(['true', 'false']).transform((value) => value === 'true').optional();
const reason = z.string().trim().min(3, 'Give a reason.').max(500);
const date = z.iso.date('Use the format YYYY-MM-DD.');

export const listUsersQuery = z.object({
  q,
  role: z.enum(['USER', 'DELIVERY', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'BLOCKED']).optional(),
  sellersOnly: flag,
  sellerStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  ...paging,
});

export const listPartnersQuery = z.object({
  q,
  status: z.enum(['NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED']).optional(),
  online: flag,
  ...paging,
});

export const listListingsQuery = z.object({
  q,
  status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED', 'REMOVED']).optional(),
  sellerId: id.optional(),
  ...paging,
});

export const listOrdersQuery = z.object({
  q,
  status: z
    .enum([
      'PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED',
      'CANCELLED', 'EXPIRED',
    ])
    .optional(),
  deliveryDate: date.optional(),
  unassigned: flag,
  overdue: flag,
  ...paging,
});

export const listPaymentsQuery = z.object({
  q,
  status: z.enum(['CAPTURED', 'FAILED']).optional(),
  ...paging,
});

export const listRefundsQuery = z.object({
  status: z.enum(['QUEUED', 'PENDING', 'PROCESSED', 'FAILED']).optional(),
  ...paging,
});

export const reviewPartnerBody = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVED') }),
  z.object({ decision: z.literal('REJECTED'), reason }),
]);

export const accountStatusBody = z.object({ status: z.enum(['ACTIVE', 'BLOCKED']) });
export const reasonBody = z.object({ reason });
export const assignBody = z.object({ partnerId: id, reason });

export const refundBody = z.object({
  amountPaise: z.number().int().min(100, 'The refund must be at least ₹1.'),
  sellerDeductionPaise: z.number().int().min(0).default(0),
  reason,
});

export const settingsBody = z.object({
  deliveryChargePaise: z.number().int().min(0).max(100_000, 'The delivery charge can be at most ₹1,000.'),
  reservationMinutes: z
    .number()
    .int('Enter whole minutes.')
    .min(5, 'Give at least 5 minutes.')
    .max(120, 'Give at most 120 minutes.'),
  samePinAreaOnly: z.boolean(),
  commissionBps: z.number().int().min(0).max(5000, 'The commission can be at most 50%.'),
});

const MAX_REPORT_DAYS = 366;
export const reportQuery = z
  .object({ from: date, to: date })
  .refine((range) => range.from <= range.to, { path: ['to'], message: 'Choose a later end date.' })
  .refine(
    (range) => (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 < MAX_REPORT_DAYS,
    { path: ['from'], message: `Choose at most ${MAX_REPORT_DAYS} days.` },
  );

/** A date range for the earnings, or neither date for all time. */
export const earningsQuery = z
  .object({ from: date.optional(), to: date.optional() })
  .refine((range) => Boolean(range.from) === Boolean(range.to), { path: ['to'], message: 'Choose both dates.' })
  .refine((range) => !range.from || range.from <= range.to, { path: ['to'], message: 'Choose a later end date.' });
