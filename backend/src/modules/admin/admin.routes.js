import { Router } from 'express';
import { pool } from '../../config/db.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams } from '../../utils/schemas.js';
import { adminComplaintsRouter } from '../complaints/complaints.routes.js';
import { adminHomeRouter } from '../home/home.routes.js';
import { getSettings, saveSettings } from '../settings/settings.service.js';
import { adminMoneyRouter } from './admin-money.routes.js';
import { adminOrdersRouter } from './admin-orders.routes.js';
import * as people from './admin-people.service.js';
import * as schemas from './admin.schemas.js';
import { reviewPartner, setAccountStatus } from './admin.service.js';
import { getDashboard, getReport } from './reports.service.js';

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole('ADMIN'));
adminRouter.use('/orders', adminOrdersRouter);
adminRouter.use('/home', adminHomeRouter);
adminRouter.use('/complaints', adminComplaintsRouter);
adminRouter.use(adminMoneyRouter);

const validId = validate({ params: idParams });

adminRouter.get('/dashboard', async (req, res) => {
  res.json({ data: await getDashboard() });
});

adminRouter.get('/reports', validate({ query: schemas.reportQuery }), async (req, res) => {
  res.json({ data: await getReport(req.valid.query) });
});

adminRouter.get('/settings', async (req, res) => {
  res.json({ data: { settings: await getSettings(pool) } });
});

adminRouter.put('/settings', validate({ body: schemas.settingsBody }), async (req, res) => {
  res.json({ data: { settings: await saveSettings(pool, req.valid.body) } });
});

adminRouter.get('/users', validate({ query: schemas.listUsersQuery }), async (req, res) => {
  res.json({ data: await people.listUsers(req.valid.query) });
});

adminRouter.get('/users/:id', validId, async (req, res) => {
  res.json({ data: { user: await people.getUser(req.valid.params.id) } });
});

adminRouter.patch(
  '/users/:id/status',
  validate({ params: idParams, body: schemas.accountStatusBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    res.json({ data: { user: await setAccountStatus(params.id, body.status) } });
  },
);

adminRouter.get(
  '/delivery-partners',
  validate({ query: schemas.listPartnersQuery }),
  async (req, res) => {
    res.json({ data: await people.listPartners(req.valid.query) });
  },
);

adminRouter.patch(
  '/delivery-partners/:id/review',
  validate({ params: idParams, body: schemas.reviewPartnerBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    res.json({ data: { partner: await reviewPartner(req.user.id, params.id, body) } });
  },
);

adminRouter.get('/listings', validate({ query: schemas.listListingsQuery }), async (req, res) => {
  res.json({ data: await people.listListings(req.valid.query) });
});

adminRouter.post(
  '/listings/:id/remove',
  validate({ params: idParams, body: schemas.reasonBody }),
  async (req, res) => {
    const { params, body } = req.valid;
    res.json({ data: { listing: await people.removeListing(params.id, body.reason) } });
  },
);

adminRouter.post('/listings/:id/restore', validId, async (req, res) => {
  res.json({ data: { listing: await people.restoreListing(req.valid.params.id) } });
});
