import { Router } from 'express';
import { pool } from '../../config/db.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { listPastFood, listRequestsForSeller } from '../listings/food-requests.service.js';
import { sellerListingsRouter } from '../listings/seller-listings.routes.js';
import { getSellerOverview } from '../orders/orders.service.js';
import { sellerOrdersRouter } from '../orders/orders.routes.js';
import { getSettings } from '../settings/settings.service.js';
import { kitchensQuery, sellerProfileBody } from './sellers.schemas.js';
import * as sellersService from './sellers.service.js';

export const sellersRouter = Router();

// Everything under /me is the logged-in user's own Seller Mode.
sellersRouter.use('/me', authenticate, requireRole('USER'));

sellersRouter.get('/me', async (req, res) => {
  const [profile, { commissionBps }] = await Promise.all([
    sellersService.getOwnProfile(req.user.id),
    getSettings(pool),
  ]);
  res.json({ data: { profile, commissionBps } });
});

sellersRouter.put('/me', validate({ body: sellerProfileBody }), async (req, res) => {
  const profile = await sellersService.saveProfile(req.user.id, req.valid.body);
  res.json({ data: { profile } });
});

sellersRouter.get('/me/overview', async (req, res) => {
  res.json({ data: await getSellerOverview(req.user.id) });
});

sellersRouter.use('/me/listings', sellerListingsRouter);
sellersRouter.use('/me/orders', sellerOrdersRouter);

sellersRouter.get('/me/requests', async (req, res) => {
  res.json({ data: { listings: await listRequestsForSeller(req.user.id) } });
});

/** Public: every kitchen, for customers to look through. */
sellersRouter.get('/', validate({ query: kitchensQuery }), async (req, res) => {
  res.json({ data: await sellersService.listKitchens(req.valid.query) });
});

sellersRouter.get('/:id/past-food', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { listings: await listPastFood({ sellerId: req.valid.params.id }) } });
});

sellersRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { seller: await sellersService.getPublicProfile(req.valid.params.id) } });
});
