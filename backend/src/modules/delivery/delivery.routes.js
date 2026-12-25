import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireApprovedPartner, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, paging, pincode } from '../../utils/schemas.js';
import * as deliveryService from './delivery.service.js';
import * as dispatch from './dispatch.service.js';
import { uploadImage } from '../../middleware/upload.js';
import { sendDocument } from '../../utils/send-document.js';
import { applicationBody, documentParams } from './application.schemas.js';
import * as application from './application.service.js';

const listQuery = z.object({ view: z.enum(['active', 'history']).default('active'), ...paging });

export const deliveryRouter = Router();
deliveryRouter.use(authenticate, requireRole('DELIVERY'));

// Open to unapproved partners too, so they can see their approval status.
deliveryRouter.get('/me', async (req, res) => {
  res.json({ data: { partner: await deliveryService.getPartner(req.user.id) } });
});

deliveryRouter.patch(
  '/area',
  validate({ body: z.object({ pincode }) }),
  async (req, res) => {
    const partner = await deliveryService.setArea(req.user.id, req.valid.body.pincode);
    res.json({ data: { partner } });
  },
);

// The approval form, also open to partners who are not approved yet.
deliveryRouter.get('/application', async (req, res) => {
  res.json({ data: { application: await application.getApplication(req.user.id) } });
});

deliveryRouter.put('/application', validate({ body: applicationBody }), async (req, res) => {
  res.json({ data: { application: await application.saveDetails(req.user.id, req.valid.body) } });
});

const validKind = validate({ params: documentParams });
deliveryRouter.put('/application/documents/:kind', validKind, uploadImage, async (req, res) => {
  const saved = await application.saveDocument(req.user.id, req.valid.params.kind, req.file.buffer);
  res.json({ data: { application: saved } });
});

deliveryRouter.get('/application/documents/:kind', validKind, async (req, res) => {
  sendDocument(res, await application.readDocument(req.user.id, req.valid.params.kind));
});

deliveryRouter.post('/application/submit', async (req, res) => {
  res.json({ data: { application: await application.submitApplication(req.user.id) } });
});

// Everything below is only for approved partners.
deliveryRouter.use(requireApprovedPartner);

deliveryRouter.patch(
  '/availability',
  validate({ body: z.object({ isOnline: z.boolean() }) }),
  async (req, res) => {
    const partner = await deliveryService.setAvailability(req.user.id, req.valid.body.isOnline);
    res.json({ data: { partner } });
  },
);

deliveryRouter.get('/requests', async (req, res) => {
  res.json({ data: { requests: await dispatch.listRequests(req.user.id) } });
});

deliveryRouter.get('/orders', validate({ query: listQuery }), async (req, res) => {
  const { view, ...page } = req.valid.query;
  res.json({
    data: await dispatch.listDeliveries(req.user.id, { active: view === 'active', ...page }),
  });
});

const validId = validate({ params: idParams });
const reply = (action) => async (req, res) => {
  res.json({ data: { delivery: await action(req.user.id, req.valid.params.id) } });
};

deliveryRouter.get('/orders/:id', validId, reply(dispatch.getDelivery));
deliveryRouter.post('/orders/:id/accept', validId, reply(dispatch.acceptRequest));
deliveryRouter.post('/orders/:id/pickup', validId, reply(dispatch.pickUp));
deliveryRouter.post(
  '/orders/:id/deliver',
  validate({
    params: idParams,
    body: z.object({ code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.') }),
  }),
  async (req, res) => {
    const { params, body } = req.valid;
    const delivery = await dispatch.completeDelivery(req.user.id, params.id, body.code);
    res.json({ data: { delivery } });
  },
);
