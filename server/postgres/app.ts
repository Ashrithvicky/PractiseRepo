import express from 'express';
import cors from 'cors';
import { authenticate, createAuthRouter } from './auth.ts';
import { createPropertiesRouter } from './properties.ts';
import { createReadRouter } from './reads.ts';
import { createTenantReadRouter } from './tenantReads.ts';
import { createAdminReadRouter } from './adminReads.ts';
import { HttpError } from './http.ts';
import { createOccupancyRouter } from './occupancy.ts';
import { createMutationRouter } from './mutations.ts';
import { createPlatformRouter } from './platform.ts';
import type { ApplicationPersistence } from './persistence.ts';

export function createApp(secret: string, persistence: ApplicationPersistence): express.Express {
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set to a random secret of at least 32 characters.');
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json());
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', name: 'StayDesk API', time: new Date().toISOString() }));
  app.use('/api/auth', createAuthRouter(persistence.auth, secret));
  app.use('/api', authenticate(persistence.auth, secret));
  app.use('/api', (req, res, next) => {
    if (res.locals.user.role === 'platformowner' && !req.path.startsWith('/platform/')) {
      res.status(403).json({ error: 'Insufficient permissions for this resource' });
      return;
    }
    next();
  });
  app.use('/api/platform', createPlatformRouter(persistence.platform));
  app.use('/api/properties', createPropertiesRouter(persistence.reads));
  app.use('/api', createReadRouter(persistence.reads));
  app.use('/api', createTenantReadRouter(persistence.reads));
  app.use('/api', createAdminReadRouter(persistence.reads));
  app.use('/api', createOccupancyRouter(persistence.writes));
  app.use('/api', createMutationRouter(persistence.writes));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
    if (error instanceof Error && 'type' in error && error.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body too large' });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error('Unable to process StayDesk request');
    res.status(500).json({ error: 'Unable to process request' });
  });
  return app;
}
