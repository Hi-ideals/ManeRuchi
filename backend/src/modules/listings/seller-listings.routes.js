import { Router } from 'express';
import { uploadImage } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import {
  newListingBody,
  imageOrderBody,
  imageParams,
  ownListingsQuery,
  updateListingBody,
} from './listings.schemas.js';
import * as service from './seller-listings.service.js';

/** Mounted under /sellers/me/listings, which already requires a logged-in USER. */
export const sellerListingsRouter = Router();

const validId = validate({ params: idParams });
const send = (res, listing, status = 200) => res.status(status).json({ data: { listing } });

sellerListingsRouter.get('/', validate({ query: ownListingsQuery }), async (req, res) => {
  res.json({ data: await service.listOwnListings(req.user.id, req.valid.query) });
});

sellerListingsRouter.post('/', validate({ body: newListingBody }), async (req, res) => {
  send(res, await service.createListing(req.user.id, req.valid.body), 201);
});

sellerListingsRouter.get('/:id', validId, async (req, res) => {
  send(res, await service.getOwnListing(req.user.id, req.valid.params.id));
});

sellerListingsRouter.patch(
  '/:id',
  validate({ params: idParams, body: updateListingBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    send(res, await service.updateListing(req.user.id, params.id, body));
  },
);

sellerListingsRouter.delete('/:id', validId, async (req, res) => {
  await service.deleteListing(req.user.id, req.valid.params.id);
  res.status(204).end();
});

sellerListingsRouter.post('/:id/publish', validId, async (req, res) => {
  send(res, await service.publishListing(req.user.id, req.valid.params.id));
});

sellerListingsRouter.post('/:id/close', validId, async (req, res) => {
  send(res, await service.closeListing(req.user.id, req.valid.params.id));
});

sellerListingsRouter.post(
  '/:id/images',
  validId,
  // Refuse strangers before reading their upload into memory.
  async (req, res, next) => {
    await service.getOwnListing(req.user.id, req.valid.params.id);
    next();
  },
  uploadImage,
  async (req, res) => {
    send(res, await service.addImage(req.user.id, req.valid.params.id, req.file.buffer), 201);
  },
);

sellerListingsRouter.put(
  '/:id/images/order',
  validate({ params: idParams, body: imageOrderBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    send(res, await service.orderImages(req.user.id, params.id, body.imageIds));
  },
);

sellerListingsRouter.delete(
  '/:id/images/:imageId',
  validate({ params: imageParams }),
  async (req, res) => {
    const { id, imageId } = req.valid.params;
    send(res, await service.removeImage(req.user.id, id, imageId));
  },
);
