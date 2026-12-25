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
import { uploadImage } from '../../middleware/upload.js';
import { sendDocument } from '../../utils/send-document.js';
import { sellerApplicationBody, sellerDocumentParams } from './seller-application.schemas.js';
import * as sellerApplication from './seller-application.service.js';
import { sellerBulkRouter } from '../bulk/bulk.routes.js';
import { kitchenReviews } from '../reviews/reviews.routes.js';

export const sellersRouter = Router();

// Everything under /me is the logged-in user's own Seller Mode.
sellersRouter.use('/me', authenticate, requireRole('USER'));

sellersRouter.get('/me', async (req, res) => {
  const [profile, { commissionBps }, application] = await Promise.all([
    sellersService.getOwnProfile(req.user.id),
    getSettings(pool),
    sellerApplication.getSellerApplication(req.user.id),
  ]);
  res.json({ data: { profile, commissionBps, approvalStatus: application.status } });
});

// The seller approval form, open before approval.
sellersRouter.get('/me/application', async (req, res) => {
  res.json({ data: { application: await sellerApplication.getSellerApplication(req.user.id) } });
});
sellersRouter.put('/me/application', validate({ body: sellerApplicationBody }), async (req, res) => {
  res.json({ data: { application: await sellerApplication.saveSellerDetails(req.user.id, req.valid.body) } });
});
const validKind = validate({ params: sellerDocumentParams });
sellersRouter.put('/me/application/documents/:kind', validKind, uploadImage, async (req, res) => {
  const application = await sellerApplication.saveSellerDocument(req.user.id, req.valid.params.kind, req.file.buffer);
  res.json({ data: { application } });
});
sellersRouter.get('/me/application/documents/:kind', validKind, async (req, res) => {
  sendDocument(res, await sellerApplication.readSellerDocument(req.user.id, req.valid.params.kind));
});
sellersRouter.post('/me/application/submit', async (req, res) => {
  res.json({ data: { application: await sellerApplication.submitSellerApplication(req.user.id) } });
});

// Opening a kitchen and everything that sells needs an approved form.
const approved = sellerApplication.requireApprovedSeller;

sellersRouter.put('/me', approved, validate({ body: sellerProfileBody }), async (req, res) => {
  const profile = await sellersService.saveProfile(req.user.id, req.valid.body);
  res.json({ data: { profile } });
});

sellersRouter.get('/me/overview', approved, async (req, res) => {
  res.json({ data: await getSellerOverview(req.user.id) });
});

sellersRouter.use('/me/listings', approved, sellerListingsRouter);
sellersRouter.use('/me/orders', approved, sellerOrdersRouter);

sellersRouter.use('/me/bulk-requests', sellerBulkRouter);

sellersRouter.get('/me/requests', approved, async (req, res) => {
  res.json({ data: { listings: await listRequestsForSeller(req.user.id) } });
});

/** Public: every kitchen, for customers to look through. */
sellersRouter.get('/', validate({ query: kitchensQuery }), async (req, res) => {
  res.json({ data: await sellersService.listKitchens(req.valid.query) });
});

sellersRouter.get('/:id/past-food', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { listings: await listPastFood({ sellerId: req.valid.params.id }) } });
});

sellersRouter.get('/:id/reviews', ...kitchenReviews);

sellersRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { seller: await sellersService.getPublicProfile(req.valid.params.id) } });
});
