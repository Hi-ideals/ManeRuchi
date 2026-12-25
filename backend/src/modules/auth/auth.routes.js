import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { createAuthLimiter, createSignupLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';
import {
  changePasswordSchema,
  loginSchema,
  registerDeliverySchema,
  registerUserSchema,
} from './auth.schemas.js';

export function createAuthRouter() {
  const router = Router();
  const limiter = createAuthLimiter();
  const signupLimiter = createSignupLimiter();
  const validLogin = validate({ body: loginSchema });

  router.post(
    '/register',
    limiter,
    signupLimiter,
    validate({ body: registerUserSchema }),
    controller.registerUser,
  );
  // Customers, sellers, delivery partners and the admin all log in here.
  router.post('/login', limiter, validLogin, controller.login);

  router.post(
    '/delivery/register',
    limiter,
    signupLimiter,
    validate({ body: registerDeliverySchema }),
    controller.registerDeliveryPartner,
  );
  // There is no admin registration. Use "npm run admin:create" on the server.

  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);
  router.post(
    '/change-password',
    limiter,
    authenticate,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  return router;
}
