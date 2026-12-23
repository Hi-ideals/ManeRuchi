import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { listRefundsForAdmin, retryRefund } from '../payments/refunds.service.js';
import {
  listAllPayouts,
  listDuePayouts,
  recordPayout,
} from '../payouts/admin-payouts.service.js';
import { pageQuery, payoutsQuery, recordPayoutBody } from '../payouts/payouts.schemas.js';
import { listPayments } from './admin-orders.service.js';
import { listPaymentsQuery, listRefundsQuery } from './admin.schemas.js';

/** Mounted inside the admin router, which already requires an ADMIN. */
export const adminMoneyRouter = Router();

adminMoneyRouter.get('/payments', validate({ query: listPaymentsQuery }), async (req, res) => {
  res.json({ data: await listPayments(req.valid.query) });
});

adminMoneyRouter.get('/refunds', validate({ query: listRefundsQuery }), async (req, res) => {
  res.json({ data: await listRefundsForAdmin(req.valid.query) });
});

adminMoneyRouter.post('/refunds/:id/retry', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { refund: await retryRefund(req.valid.params.id) } });
});

adminMoneyRouter.get('/payouts/due', validate({ query: pageQuery }), async (req, res) => {
  res.json({ data: await listDuePayouts(req.valid.query) });
});

adminMoneyRouter.get('/payouts', validate({ query: payoutsQuery }), async (req, res) => {
  res.json({ data: await listAllPayouts(req.valid.query) });
});

adminMoneyRouter.post('/payouts', validate({ body: recordPayoutBody }), async (req, res) => {
  res.status(201).json({ data: { payout: await recordPayout(req.user.id, req.valid.body) } });
});
