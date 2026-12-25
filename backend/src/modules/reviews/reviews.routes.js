import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { idParams, paging } from '../../utils/schemas.js';
import * as service from './reviews.service.js';

export const reviewBody = z.object({
  rating: z.number().int().min(1, 'Pick from 1 to 5 stars.').max(5, 'Pick from 1 to 5 stars.'),
  comment: z.string().trim().max(1000, 'Keep it under 1000 letters.').default(''),
});
const listQuery = z.object({ page: paging.page, pageSize: z.coerce.number().int().min(1).max(50).default(10) });
export const adminReviewsQuery = z.object({ rating: z.coerce.number().int().min(1).max(5).optional(), ...paging });

const reviewList = (list) => [
  validate({ params: idParams, query: listQuery }),
  async (req, res) => {
    res.json({ data: await list(req.valid.params.id, req.valid.query) });
  },
];

/** Public: GET /listings/:id/reviews and GET /sellers/:id/reviews. */
export const dishReviews = reviewList(service.listDishReviews);
export const kitchenReviews = reviewList(service.listKitchenReviews);

/** Mounted on the customer's orders router: /orders/:id/review. */
export function addOrderReviewRoutes(router) {
  router.put('/:id/review', validate({ params: idParams, body: reviewBody }), async (req, res) => {
    const review = await service.saveReview(req.user.id, req.valid.params.id, req.valid.body);
    res.json({ data: { review } });
  });
  router.delete('/:id/review', validate({ params: idParams }), async (req, res) => {
    await service.deleteOwnReview(req.user.id, req.valid.params.id);
    res.status(204).end();
  });
}

/** Mounted inside the admin router, which already requires an ADMIN. */
export const adminReviewsRouter = Router();

adminReviewsRouter.get('/', validate({ query: adminReviewsQuery }), async (req, res) => {
  res.json({ data: await service.listAllReviews(req.valid.query) });
});

adminReviewsRouter.delete('/:id', validate({ params: idParams }), async (req, res) => {
  await service.removeReview(req.valid.params.id);
  res.status(204).end();
});
