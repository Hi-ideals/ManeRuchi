import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, paging } from '../../utils/schemas.js';
import * as service from './notifications.service.js';

const listQuery = z.object({
  unreadOnly: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  ...paging,
});

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json({ data: await service.listNotifications(req.user.id, req.valid.query) });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await service.markAllRead(req.user.id);
  res.status(204).end();
});

notificationsRouter.post('/:id/read', validate({ params: idParams }), async (req, res) => {
  await service.markRead(req.user.id, req.valid.params.id);
  res.status(204).end();
});
