import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { createAuthLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { pageQuery, payoutAccountBody } from './payouts.schemas.js';
import * as service from './payouts.service.js';

/** A seller's or delivery partner's own earnings, payouts and account details. */
export function createPayoutsRouter() {
  const router = Router();
  router.use(authenticate, requireRole('USER', 'DELIVERY'));

  router.get('/', validate({ query: pageQuery }), async (req, res) => {
    res.json({ data: await service.listPayouts(req.user.id, req.valid.query) });
  });

  router.get('/earnings', validate({ query: pageQuery }), async (req, res) => {
    res.json({ data: await service.listEarnings(req.user.id, req.valid.query) });
  });

  router.get('/account', async (req, res) => {
    res.json({ data: { account: await service.getAccount(req.user.id) } });
  });

  router.put(
    '/account',
    createAuthLimiter(),
    validate({ body: payoutAccountBody }),
    async (req, res) => {
      res.json({ data: { account: await service.saveAccount(req.user.id, req.valid.body) } });
    },
  );
  return router;
}
