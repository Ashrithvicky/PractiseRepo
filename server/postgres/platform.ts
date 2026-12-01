import express from 'express';
import { asyncHandler, userFrom } from './http.ts';
import type { PlatformPersistence } from './platformPersistence.ts';

export function createPlatformRouter(persistence: PlatformPersistence): express.Router {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (userFrom(res).role !== 'platformowner') {
      res.status(403).json({ error: 'Insufficient permissions for this resource' });
      return;
    }
    next();
  });
  router.get('/organizations', asyncHandler(async (_req, res) => {
    res.json(await persistence.listOrganizations());
  }));
  return router;
}
