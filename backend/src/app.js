import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { query } from './config/db.js';
import { env, uploadDir } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { createApiLimiter } from './middleware/rate-limit.js';
import { addressesRouter } from './modules/addresses/addresses.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { bulkRouter } from './modules/bulk/bulk.routes.js';
import { complaintsRouter } from './modules/complaints/complaints.routes.js';
import { deliveryRouter } from './modules/delivery/delivery.routes.js';
import { homeRouter } from './modules/home/home.routes.js';
import { listingsRouter } from './modules/listings/listings.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { ordersRouter } from './modules/orders/orders.routes.js';
import { webhookRouter } from './modules/payments/webhook.routes.js';
import { createPayoutsRouter } from './modules/payouts/payouts.routes.js';
import { sellersRouter } from './modules/sellers/sellers.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGINS, credentials: true }));

  app.use(
    '/uploads',
    // The frontend may be on another origin. File names never repeat, so cache for good.
    helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }),
    express.static(uploadDir, { index: false, immutable: true, maxAge: '1y' }),
  );

  app.get('/api/v1/health', async (req, res) => {
    await query('SELECT 1');
    res.json({ data: { status: 'ok' } });
  });

  // Before the rate limit and JSON parsing: Razorpay sends many events, signed as raw bytes.
  app.use('/api/v1/payments/webhook', webhookRouter);

  app.use('/api/v1', createApiLimiter());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/home', homeRouter);
  app.use('/api/v1/sellers', sellersRouter);
  app.use('/api/v1/listings', listingsRouter);
  app.use('/api/v1/addresses', addressesRouter);
  app.use('/api/v1/orders', ordersRouter);
  app.use('/api/v1/bulk-requests', bulkRouter);
  app.use('/api/v1/payouts', createPayoutsRouter());
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/complaints', complaintsRouter);
  app.use('/api/v1/delivery', deliveryRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
