import express from 'express';
import jwt from 'jsonwebtoken';
import { asyncHandler, HttpError, text, userFrom, type AuthUser } from './http.ts';
import { AuthPersistenceError, type AuthPersistence } from './authContract.ts';

import { SESSION_SECONDS } from './sessionPolicy.ts';
import { createSignInLimiter } from './signInLimit.ts';

function mapAuthError(error: unknown): never {
  if (!(error instanceof AuthPersistenceError)) throw error;
  switch (error.code) {
    case 'invalid-credentials': throw new HttpError(401, 'Invalid email or password');
    case 'incorrect-password': throw new HttpError(401, 'Current password is incorrect');
    case 'forbidden': throw new HttpError(403, 'Invalid or expired token');
    case 'conflict': throw new HttpError(409, 'Unable to update the linked tenant profile; contact an administrator');
  }
}

export function createAuthRouter(persistence: AuthPersistence, secret: string): express.Router {
  const router = express.Router();
  const signInLimit = createSignInLimiter();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post('/sign-in', asyncHandler(async (req, res) => {
    const retryAfter = signInLimit(req.ip ?? req.socket.remoteAddress ?? '');
    if (retryAfter) {
      res.setHeader('Retry-After', String(retryAfter));
      throw new HttpError(429, 'Too many sign-in attempts. Try again shortly.');
    }
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
        typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 72) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    let result: Awaited<ReturnType<AuthPersistence['signIn']>>;
    try {
      result = await persistence.signIn(email, password, req.ip);
    } catch (error) {
      mapAuthError(error);
    }
    const token = jwt.sign({ id: result.user.id }, secret, {
      algorithm: 'HS256', expiresIn: SESSION_SECONDS, jwtid: result.tokenId,
    });
    const { propertyIds, ...user } = result.user;
    res.json({ token, expiresIn: SESSION_SECONDS, user: { ...user, propertyIds } });
  }));
  router.use(authenticate(persistence, secret));
  router.post('/sign-out', asyncHandler(async (_req, res) => {
    await persistence.signOut(res.locals.sessionId, userFrom(res).id);
    res.status(204).end();
  }));
  router.put('/profile', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const body: unknown = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid profile details');
    const input = body as Record<string, unknown>;
    const hasEmergency = Object.prototype.hasOwnProperty.call(input, 'emergencyPhone');
    const validPhone = (value: unknown): value is string => {
      if (typeof value !== 'string' || value.length > 30 || !/^\+?[0-9 ()-]+$/.test(value.trim())) return false;
      const digits = value.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15;
    };
    if (Object.keys(input).some((key) => !['name', 'phone', 'emergencyPhone'].includes(key)) ||
        !text(input.name, 150) || /[\x00-\x1f\x7f]/.test(input.name) || !validPhone(input.phone) ||
        (hasEmergency && input.emergencyPhone !== null && !validPhone(input.emergencyPhone)) ||
        (hasEmergency && user.role !== 'tenant')) throw new HttpError(400, 'Invalid profile details');
    const profile = {
      name: input.name.trim(),
      phone: input.phone.trim(),
      ...(hasEmergency ? { emergencyPhone: typeof input.emergencyPhone === 'string' ? input.emergencyPhone.trim() : null } : {}),
    };
    try {
      await persistence.updateProfile(user, res.locals.sessionId, profile, req.ip);
    } catch (error) {
      mapAuthError(error);
    }
    res.json({ user: { ...user, name: profile.name, phone: profile.phone } });
  }));
  router.post('/password', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword, 'utf8') > 72 ||
        typeof newPassword !== 'string' || Array.from(newPassword).length < 12 ||
        Buffer.byteLength(newPassword, 'utf8') > 72 || !newPassword.trim() || currentPassword === newPassword) {
      throw new HttpError(400, 'Use a different password of at least 12 characters and at most 72 UTF-8 bytes');
    }
    try {
      await persistence.changePassword(user, res.locals.sessionId, currentPassword, newPassword, req.ip);
    } catch (error) {
      mapAuthError(error);
    }
    res.json({ message: 'Password changed. Sign in again.' });
  }));
  router.get('/me', asyncHandler(async (_req, res) => {
    const user = userFrom(res);
    const result = await persistence.getMe(user);
    res.json({ user, ...result });
  }));
  return router;
}

export function authenticate(persistence: AuthPersistence, secret: string): express.RequestHandler {
  return asyncHandler(async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') || '');
    if (!match) {
      res.status(401).json({ error: 'Access token required' });
      return;
    }
    let payload: jwt.JwtPayload | string;
    try {
      payload = jwt.verify(match[1], secret, { algorithms: ['HS256'], maxAge: SESSION_SECONDS });
    } catch {
      res.status(403).json({ error: 'Invalid or expired token' });
      return;
    }
    if (typeof payload === 'string' || !Number.isSafeInteger(payload.id) || payload.id <= 0 ||
        typeof payload.jti !== 'string' || !payload.jti) {
      res.status(403).json({ error: 'Invalid or expired token' });
      return;
    }
    const user = await persistence.authenticate(payload.jti, payload.id, Math.floor(Date.now() / 1000));
    if (!user) {
      res.status(403).json({ error: 'Invalid or expired token' });
      return;
    }
    res.locals.user = user as AuthUser;
    res.locals.sessionId = payload.jti;
    next();
  });
}
