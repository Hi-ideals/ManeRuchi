import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireApprovedPartner, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, paging, pincode } from '../../utils/schemas.js';
import * as deliveryService from './delivery.service.js';
import * as dispatch from './dispatch.service.js';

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
