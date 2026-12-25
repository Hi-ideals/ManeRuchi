import { env, isProduction } from '../../config/env.js';
import * as authService from './auth.service.js';

const COOKIE_NAME = 'refresh_token';
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

function sendSession(res, session, status = 200) {
  res.cookie(COOKIE_NAME, session.refreshToken, {
    ...cookieOptions,
    maxAge: env.REFRESH_TOKEN_DAYS * 86_400_000,
  });
  res.status(status).json({ data: { user: session.user, accessToken: session.accessToken } });
}

export async function registerUser(req, res) {
  sendSession(res, await authService.registerUser(req.valid.body), 201);
}

export async function registerDeliveryPartner(req, res) {
  sendSession(res, await authService.registerDeliveryPartner(req.valid.body), 201);
}

/** One login for every kind of account. The answer says the role, so the app opens the right area. */
export async function login(req, res) {
  sendSession(res, await authService.login(req.valid.body));
}

export async function refresh(req, res) {
  sendSession(res, await authService.refreshSession(req.cookies[COOKIE_NAME]));
}

export async function logout(req, res) {
  await authService.logout(req.cookies[COOKIE_NAME]);
  res.clearCookie(COOKIE_NAME, cookieOptions).status(204).end();
}

export async function me(req, res) {
  res.json({ data: { user: await authService.getAccount(req.user.id) } });
}

export async function changePassword(req, res) {
  sendSession(res, await authService.changePassword(req.user.id, req.valid.body));
}
