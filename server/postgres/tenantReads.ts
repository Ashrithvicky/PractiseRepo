import express from 'express';
import { asyncHandler, userFrom } from './http.ts';
import type { ApplicationReadPersistence } from './readPersistence.ts';

export function createTenantReadRouter(persistence: ApplicationReadPersistence): express.Router {
  const router = express.Router();
  router.use('/tenant', (req, res, next) => {
    if (userFrom(res).role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }
    next();
  });
  router.get('/tenant/me', asyncHandler(async (_req, res) => {
    const user = userFrom(res);
    const period = new Date().toISOString().slice(0, 7);
    const tenant = await persistence.getTenantPortalDetails(user.id, period);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant record not found' });
      return;
    }
    const { paid, ...details } = tenant;
    const paidAmount = paid;
    res.json({ ...details, currentPeriod: period, currentMonthPaid: paidAmount,
      currentMonthDue: Math.max(0, tenant.rent - paidAmount) });
  }));
  router.get('/tenant/roommates', asyncHandler(async (_req, res) => {
    const user = userFrom(res);
    const rows = await persistence.listRoommates(user.id);
    res.json(rows.map((row) => ({ id: row.id, name: row.name, bedNumber: row.bed_number,
      shareContact: row.share_contact === 1, phone: row.phone })));
  }));
  const tenantRead = (suffix: 'payments' | 'complaints' | 'requests') => {
    router.get(`/tenant/${suffix}`, asyncHandler(async (_req, res) => {
      const user = userFrom(res);
      if (!user.tenantId) {
        res.status(404).json({ error: 'Stay not found' });
        return;
      }
      const rows = suffix === 'payments' ? await persistence.listTenantPayments(user.id, user.tenantId)
        : suffix === 'complaints' ? await persistence.listTenantComplaints(user.id, user.tenantId)
          : await persistence.listTenantRequests(user.id, user.tenantId);
      res.json(rows);
    }));
  };
  tenantRead('payments');
  tenantRead('complaints');
  tenantRead('requests');
  return router;
}
