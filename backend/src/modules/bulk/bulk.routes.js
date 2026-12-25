import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { LISTING_FROM, LISTING_SELECT, toPublicListing } from '../listings/listings.repository.js';
import { requireApprovedSeller } from '../sellers/seller-application.service.js';
import { query } from '../../config/db.js';
import { acceptBody, bulkRequestBody, declineBody } from './bulk.schemas.js';
import * as bulk from './bulk.service.js';

const validId = validate({ params: idParams });

/** The customer's side: ask a kitchen for many plates, see the answer, and pay for an offer. */
export const bulkRouter = Router();
bulkRouter.use(authenticate, requireRole('USER'));

bulkRouter.post('/', validate({ body: bulkRequestBody }), async (req, res) => {
  res.status(201).json({ data: { request: await bulk.createRequest(req.user.id, req.valid.body) } });
});

bulkRouter.get('/', async (req, res) => {
  res.json({ data: { requests: await bulk.listForCustomer(req.user.id) } });
});

/** One request, and the private food to pay for once the kitchen said yes. */
bulkRouter.get('/:id', validId, async (req, res) => {
  const request = await bulk.getForCustomer(req.user.id, req.valid.params.id);
  let offer = null;
  if (request.offerListingId) {
    const { rows } = await query(`${LISTING_SELECT} ${LISTING_FROM} WHERE l.id = $1`, [request.offerListingId]);
    offer = rows[0] ? toPublicListing(rows[0]) : null;
  }
  res.json({ data: { request, offer } });
});

bulkRouter.post('/:id/cancel', validId, async (req, res) => {
  res.json({ data: { request: await bulk.cancelRequest(req.user.id, req.valid.params.id) } });
});

/** The kitchen's side, mounted under /sellers/me/bulk-requests. Only approved sellers. */
export const sellerBulkRouter = Router();
sellerBulkRouter.use(requireApprovedSeller);

sellerBulkRouter.get('/', async (req, res) => {
  res.json({ data: { requests: await bulk.listForSeller(req.user.id) } });
});
sellerBulkRouter.post('/:id/accept', validate({ params: idParams, body: acceptBody }), async (req, res) => {
  res.json({ data: { request: await bulk.acceptRequest(req.user.id, req.valid.params.id, req.valid.body) } });
});
sellerBulkRouter.post('/:id/decline', validate({ params: idParams, body: declineBody }), async (req, res) => {
  res.json({ data: { request: await bulk.declineRequest(req.user.id, req.valid.params.id, req.valid.body) } });
});
