import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, phone, pincode } from '../../utils/schemas.js';
import * as service from './addresses.service.js';

const addressBody = z.object({
  label: z.string().trim().min(1).max(30).default('Home'),
  recipientName: z.string().trim().min(2, 'Enter the name of the person receiving.').max(100),
  phone,
  line1: z.string().trim().min(5, 'Enter the house, street and area.').max(300),
  landmark: z.string().trim().max(150).default(''),
  city: z.string().trim().min(2, 'Enter a city.').max(60),
  pincode,
  isDefault: z.boolean().optional(),
});

export const addressesRouter = Router();
addressesRouter.use(authenticate, requireRole('USER'));

addressesRouter.get('/', async (req, res) => {
  res.json({ data: { addresses: await service.listAddresses(req.user.id) } });
});

addressesRouter.post('/', validate({ body: addressBody }), async (req, res) => {
  const address = await service.createAddress(req.user.id, req.valid.body);
  res.status(201).json({ data: { address } });
});

addressesRouter.put('/:id', validate({ params: idParams, body: addressBody }), async (req, res) => {
  const { params, body } = req.valid;
  res.json({ data: { address: await service.updateAddress(req.user.id, params.id, body) } });
});

addressesRouter.delete('/:id', validate({ params: idParams }), async (req, res) => {
  await service.deleteAddress(req.user.id, req.valid.params.id);
  res.status(204).end();
});
