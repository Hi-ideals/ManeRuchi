import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import {
  assignPartner,
  completeByAdmin,
  reopenDelivery,
} from '../delivery/admin-dispatch.service.js';
import { cancelOrderByAdmin, completePickupByAdmin } from '../orders/orders.service.js';
import { getOrder, listOrders, refundDeliveredOrder } from './admin-orders.service.js';
import { assignBody, listOrdersQuery, reasonBody, refundBody } from './admin.schemas.js';

/** Mounted inside the admin router, which already requires an ADMIN. */
export const adminOrdersRouter = Router();

adminOrdersRouter.get('/', validate({ query: listOrdersQuery }), async (req, res) => {
  res.json({ data: await listOrders(req.valid.query) });
});

adminOrdersRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ data: { order: await getOrder(req.valid.params.id) } });
});

/** Runs one admin action and answers with the order as it is afterwards. */
const action = (path, bodySchema, work) =>
  adminOrdersRouter.post(
    `/:id/${path}`,
    validate({ params: idParams, body: bodySchema }),
    async (req, res) => {
      const { params, body } = req.valid;
      await work(req.user.id, params.id, body);
      res.json({ data: { order: await getOrder(params.id) } });
    },
  );

action('cancel', reasonBody, (adminId, id, body) => cancelOrderByAdmin(adminId, id, body.reason));
action('assign', assignBody, assignPartner);
action('reopen', reasonBody, (adminId, id, body) => reopenDelivery(adminId, id, body.reason));
action('complete', reasonBody, async (adminId, id, body) => {
  const { fulfilment } = await getOrder(id);
  if (fulfilment === 'PICKUP') await completePickupByAdmin(adminId, id, body.reason);
  else await completeByAdmin(adminId, id, body.reason);
});
action('refund', refundBody, refundDeliveredOrder);
