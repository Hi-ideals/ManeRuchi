import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { browseListings, getPublicListing } from './browse.service.js';
import { browseQuery, soldOutQuery } from './listings.schemas.js';
import * as requests from './food-requests.service.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { dishReviews } from '../reviews/reviews.routes.js';

/** Public pages. Sellers manage their food under /sellers/me/listings. */
export const listingsRouter = Router();

/** The food this customer asked for again. Before /:id, which would read it as an id. */
/** Public: recently sold-out food from every kitchen, which customers can ask for again. */
listingsRouter.get('/sold-out', validate({ query: soldOutQuery }), async (req, res) => {
  res.json({ data: { listings: await requests.listPastFood(req.valid.query) } });
});

listingsRouter.get('/requested', authenticate, requireRole('USER'), async (req, res) => {
  res.json({ data: { listingIds: await requests.listOwnRequests(req.user.id) } });
});

listingsRouter.get('/', validate({ query: browseQuery }), async (req, res) => {
  res.json({ data: await browseListings(req.valid.query) });
});

listingsRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { listing: await getPublicListing(req.valid.params.id) } });
});

listingsRouter.get('/:id/reviews', ...dishReviews);

const asking = [authenticate, requireRole('USER'), validate({ params: idParams })];
listingsRouter.put('/:id/request', ...asking, async (req, res) => {
  await requests.requestFood(req.user.id, req.valid.params.id);
  res.status(204).end();
});
listingsRouter.delete('/:id/request', ...asking, async (req, res) => {
  await requests.withdrawRequest(req.user.id, req.valid.params.id);
  res.status(204).end();
});
