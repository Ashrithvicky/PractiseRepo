import express from 'express';
import { asyncHandler, parseId, userFrom } from './http.ts';
import type { ApplicationReadPersistence } from './readPersistence.ts';

export function createAdminReadRouter(persistence: ApplicationReadPersistence): express.Router {
  const router = express.Router();
  router.get('/payments/:id/receipt', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Receipt not found' });
      return;
    }
    const receipt = await persistence.getPaymentReceipt(user, id);
    if (!receipt) {
      res.status(404).json({ error: 'Receipt not found or access denied' });
      return;
    }
    res.json(receipt);
  }));
  router.use('/superadmin', (_req, res, next) => {
    if (userFrom(res).role !== 'superadmin') {
      res.status(403).json({ error: 'Insufficient permissions for this resource' });
      return;
    }
    next();
  });
  router.get('/superadmin/stats', asyncHandler(async (_req, res) => {
    const row = await persistence.getPlatformStats(userFrom(res));
    res.json({ totalProperties: row.properties, totalOwners: row.owners, activeTenants: row.tenants,
      totalBeds: row.beds, occupiedBeds: row.occupied,
      occupancyRate: row.beds ? Math.round(row.occupied / row.beds * 100) : 0 });
  }));
  router.get('/superadmin/audit', asyncHandler(async (_req, res) => {
    res.json(await persistence.listAuditEvents(userFrom(res)));
  }));
  router.get('/backup/export', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const raw = req.query.propertyId;
    const propertyId = typeof raw === 'string' ? parseId(raw) : null;
    if (user.role === 'tenant' || (raw !== undefined && propertyId === null) ||
        (raw === undefined && user.role !== 'superadmin')) {
      res.status(400).json({ error: 'A valid propertyId is required' });
      return;
    }
    if (propertyId && !await persistence.canAccessProperty(user, propertyId, true)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    const exported = await persistence.exportBackup(user, propertyId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="staydesk-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), version: '2.0.0', ...exported }, null, 2));
  }));
  return router;
}
