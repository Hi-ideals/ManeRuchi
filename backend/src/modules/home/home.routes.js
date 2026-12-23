import { Router } from 'express';
import { uploadImage } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import * as schemas from './home.schemas.js';
import * as home from './home.service.js';

/** Public: what the home page shows besides the food itself. */
export const homeRouter = Router();
homeRouter.get('/', async (req, res) => {
  res.json({ data: await home.getHome() });
});

/** Mounted under /admin, which already checks the role. */
export const adminHomeRouter = Router();
const validId = validate({ params: idParams });

adminHomeRouter.get('/', async (req, res) => {
  res.json({ data: await home.getHomeForAdmin() });
});

adminHomeRouter.put('/hero-image', uploadImage, async (req, res) => {
  await home.setHeroImage(req.file.buffer);
  res.sendStatus(204);
});
adminHomeRouter.delete('/hero-image', async (req, res) => {
  await home.setHeroImage(null);
  res.sendStatus(204);
});

adminHomeRouter.post('/categories', validate({ body: schemas.createCategoryBody }), async (req, res) => {
  res.status(201).json({ data: { category: await home.createCategory(req.valid.body) } });
});
adminHomeRouter.put('/categories/order', validate({ body: schemas.categoryOrderBody }), async (req, res) => {
  await home.orderCategories(req.valid.body.ids);
  res.sendStatus(204);
});
adminHomeRouter.patch(
  '/categories/:id',
  validate({ params: idParams, body: schemas.updateCategoryBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    res.json({ data: { category: await home.updateCategory(params.id, body) } });
  },
);
adminHomeRouter.delete('/categories/:id', validId, async (req, res) => {
  await home.deleteCategory(req.valid.params.id);
  res.sendStatus(204);
});
adminHomeRouter.put('/categories/:id/image', validId, uploadImage, async (req, res) => {
  await home.setCategoryImage(req.valid.params.id, req.file.buffer);
  res.sendStatus(204);
});
adminHomeRouter.delete('/categories/:id/image', validId, async (req, res) => {
  await home.setCategoryImage(req.valid.params.id, null);
  res.sendStatus(204);
});
