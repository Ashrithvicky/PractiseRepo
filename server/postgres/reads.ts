import express from 'express';
import { asyncHandler, parseId, userFrom } from './http.ts';
import type { ApplicationReadPersistence, ManagerReadKind } from './readPersistence.ts';

export function createReadRouter(persistence: ApplicationReadPersistence): express.Router {
  const router = express.Router();
  const managerRead = (suffix: ManagerReadKind) => {
    router.get(`/properties/:propertyId/${suffix}`, asyncHandler(async (req, res) => {
      const user = userFrom(res);
      const propertyId = parseId(req.params.propertyId);
      if (!propertyId || !await persistence.canAccessProperty(user, propertyId, true)) {
        res.status(403).json({ error: 'Access denied to this property' });
        return;
      }
      const period = typeof req.query.period === 'string' ? req.query.period
        : (suffix === 'payments' || suffix === 'expenses' ? '' : new Date().toISOString().slice(0, 7));
      if (suffix === 'tenants') {
        const rows = await persistence.listManagerTenants(user, propertyId, period);
        const status = req.query.status;
        const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
        res.json(rows.filter((tenant) =>
          (status !== 'active' && status !== 'checkedout' || tenant.status === status) &&
          (!search || [tenant.name, tenant.phone, tenant.room_number, tenant.email, tenant.id_detail]
            .some((value) => typeof value === 'string' && value.toLowerCase().includes(search)))));
        return;
      }
      if (suffix === 'reminders') {
        const rows = await persistence.listManagerReminders(user, propertyId, period);
        res.json(rows.map((tenant) => {
          const balance = Math.max(0, tenant.rent - tenant.paid_amount);
          const digits = tenant.phone.replace(/\D/g, '');
          const phone = digits.startsWith('91') ? digits : `91${digits}`;
          const text = `Hi ${tenant.name}, this is a friendly reminder that ₹${balance} rent is pending for ${period} for Room ${tenant.room_number} (${tenant.property_name}). Kindly clear the dues or reach out if already paid. Thank you!`;
          return { ...tenant, balance, isFullyPaid: balance === 0,
            whatsappUrl: `https://wa.me/${phone}?text=${encodeURIComponent(text)}`, reminderText: text };
        }));
        return;
      }
      const rows = suffix === 'payments' ? await persistence.listManagerPayments(user, propertyId, period)
        : suffix === 'expenses' ? await persistence.listManagerExpenses(user, propertyId, period)
          : await persistence.listManagerComplaints(user, propertyId);
      res.json(rows);
    }));
  };
  managerRead('tenants');
  managerRead('payments');
  managerRead('expenses');
  managerRead('complaints');
  managerRead('reminders');

  router.get('/properties/:propertyId/notices', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    if (!propertyId || !await persistence.canAccessProperty(user, propertyId, false)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    res.json(await persistence.listPropertyNotices(user, propertyId));
  }));
  router.get('/properties/:propertyId/reports/summary', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    if (!propertyId || !await persistence.canAccessProperty(user, propertyId, true)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    const period = typeof req.query.period === 'string' ? req.query.period : new Date().toISOString().slice(0, 7);
    const totals = await persistence.getPropertySummary(user, propertyId, period);
    const totalExpenses = totals.expenses.reduce((sum, item) => sum + item.cat_total, 0);
    res.json({ period, expectedRent: totals.expected, collectedRent: totals.collected,
      outstandingRent: totals.outstanding, totalExpenses,
      netCashFlow: totals.collected - totalExpenses, totalDeposits: totals.deposits,
      totalBeds: totals.totalBeds, occupiedBeds: totals.occupiedBeds,
      vacantBeds: totals.totalBeds - totals.occupiedBeds,
      occupancyRate: totals.totalBeds ? Math.round(100 * totals.occupiedBeds / totals.totalBeds) : 0,
      expenseBreakdown: totals.expenses });
  }));
  return router;
}
