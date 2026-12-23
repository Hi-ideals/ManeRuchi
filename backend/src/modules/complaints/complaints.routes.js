import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { id, idParams, paging } from '../../utils/schemas.js';
import * as service from './complaints.service.js';

const message = z.string().trim().min(5, 'Describe the problem.').max(2000);
const listParams = z.object({ status: z.enum(['OPEN', 'RESOLVED']).optional(), ...paging });
const messageRequest = validate({ params: idParams, body: z.object({ message }) });
const validId = validate({ params: idParams });

export const complaintsRouter = Router();
complaintsRouter.use(authenticate, requireRole('USER', 'DELIVERY'));

complaintsRouter.get('/', validate({ query: listParams }), async (req, res) => {
  res.json({ data: await service.listComplaints({ userId: req.user.id, ...req.valid.query }) });
});

complaintsRouter.post(
  '/',
  validate({ body: z.object({ orderId: id, message }) }),
  async (req, res) => {
    const complaint = await service.raiseComplaint(req.user.id, req.valid.body);
    res.status(201).json({ data: { complaint } });
  },
);

complaintsRouter.get('/:id', validId, async (req, res) => {
  res.json({ data: { complaint: await service.getComplaint(req.valid.params.id, req.user.id) } });
});

complaintsRouter.post('/:id/messages', messageRequest, async (req, res) => {
  const { params, body } = req.valid;
  const complaint = await service.replyAsUser(req.user.id, params.id, body.message);
  res.status(201).json({ data: { complaint } });
});

/** Mounted inside the admin router, which already requires an ADMIN. */
export const adminComplaintsRouter = Router();

adminComplaintsRouter.get('/', validate({ query: listParams }), async (req, res) => {
  res.json({ data: await service.listComplaints(req.valid.query) });
});

adminComplaintsRouter.get('/:id', validId, async (req, res) => {
  res.json({ data: { complaint: await service.getComplaint(req.valid.params.id) } });
});

const answer = (options) => async (req, res) => {
  const { params, body } = req.valid;
  const complaint = await service.answerAsAdmin(req.user.id, params.id, body.message, options);
  res.json({ data: { complaint } });
};
adminComplaintsRouter.post('/:id/messages', messageRequest, answer());
adminComplaintsRouter.post('/:id/resolve', messageRequest, answer({ resolve: true }));
