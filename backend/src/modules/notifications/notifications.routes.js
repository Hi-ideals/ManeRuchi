import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, paging } from '../../utils/schemas.js';
import * as service from './notifications.service.js';
import * as push from './push.service.js';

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

// Phone notifications. The browser hands over where to send them and the keys to lock them with.
const endpoint = z.url().max(1000).refine(push.isPushService, 'This is not a push service address.');
const subscriptionBody = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
const endpointBody = z.object({ endpoint });

notificationsRouter.get('/push', (req, res) => {
  res.json({ data: { enabled: push.pushEnabled, publicKey: push.pushEnabled ? env.VAPID_PUBLIC_KEY : null } });
});

notificationsRouter.put('/push', validate({ body: subscriptionBody }), async (req, res) => {
  await push.saveSubscription(req.user.id, req.valid.body);
  res.status(204).end();
});

notificationsRouter.post('/push/check', validate({ body: endpointBody }), async (req, res) => {
  res.json({ data: { active: await push.hasSubscription(req.user.id, req.valid.body.endpoint) } });
});

notificationsRouter.post('/push/test', validate({ body: endpointBody }), async (req, res) => {
  res.json({ data: { sent: await push.sendTestAlert(req.user.id, req.valid.body.endpoint) } });
});

notificationsRouter.delete('/push', validate({ body: endpointBody }), async (req, res) => {
  await push.removeSubscription(req.user.id, req.valid.body.endpoint);
  res.status(204).end();
});

notificationsRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { notification: await service.getNotification(req.user.id, req.valid.params.id) } });
});
