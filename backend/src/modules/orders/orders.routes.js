import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { startPayment, verifyPayment } from '../payments/payments.service.js';
import {
  listOrdersQuery,
  placeOrderBody,
  placeOrderHeaders,
  quoteBody,
  sellerOrdersQuery,
  sellerStatusBody,
  handOverBody,
  verifyPaymentBody,
} from './orders.schemas.js';
import * as service from './orders.service.js';
import { placeOrder, quoteOrder } from './place-order.service.js';
import { addOrderReviewRoutes } from '../reviews/reviews.routes.js';

const validId = validate({ params: idParams });

/** The customer's own orders. */
export const ordersRouter = Router();
ordersRouter.use(authenticate, requireRole('USER'));

ordersRouter.post('/quote', validate({ body: quoteBody }), async (req, res) => {
  res.json({ data: { quote: await quoteOrder(req.user.id, req.valid.body) } });
});

ordersRouter.post(
  '/',
  validate({ headers: placeOrderHeaders, body: placeOrderBody }),
  async (req, res) => {
    const { headers, body } = req.valid;
    const { id, created } = await placeOrder(req.user.id, headers['idempotency-key'], body);
    const order = await service.getCustomerOrder(req.user.id, id);
    res.status(created ? 201 : 200).json({ data: { order } });
  },
);

ordersRouter.get('/', validate({ query: listOrdersQuery }), async (req, res) => {
  res.json({ data: await service.listCustomerOrders(req.user.id, req.valid.query) });
});

ordersRouter.get('/:id', validId, async (req, res) => {
  res.json({ data: { order: await service.getCustomerOrder(req.user.id, req.valid.params.id) } });
});

ordersRouter.post('/:id/cancel', validId, async (req, res) => {
  res.json({ data: { order: await service.cancelUnpaidOrder(req.user.id, req.valid.params.id) } });
});

ordersRouter.post('/:id/payment', validId, async (req, res) => {
  res.json({ data: { payment: await startPayment(req.user.id, req.valid.params.id) } });
});

ordersRouter.post(
  '/:id/payment/verify',
  validate({ params: idParams, body: verifyPaymentBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    await verifyPayment(req.user.id, params.id, body);
    res.json({ data: { order: await service.getCustomerOrder(req.user.id, params.id) } });
  },
);

addOrderReviewRoutes(ordersRouter);

/** Mounted under /sellers/me/orders, which already requires a logged-in USER. */
export const sellerOrdersRouter = Router();

sellerOrdersRouter.get('/', validate({ query: sellerOrdersQuery }), async (req, res) => {
  res.json({ data: await service.listSellerOrders(req.user.id, req.valid.query) });
});

sellerOrdersRouter.get('/:id', validId, async (req, res) => {
  res.json({ data: { order: await service.getSellerOrder(req.user.id, req.valid.params.id) } });
});

sellerOrdersRouter.post(
  '/:id/handover',
  validate({ params: idParams, body: handOverBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    res.json({ data: { order: await service.handOverPickup(req.user.id, params.id, body.code) } });
  },
);

sellerOrdersRouter.patch(
  '/:id/status',
  validate({ params: idParams, body: sellerStatusBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    const order = await service.updateSellerOrderStatus(req.user.id, params.id, body.status);
    res.json({ data: { order } });
  },
);
