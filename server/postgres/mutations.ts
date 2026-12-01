import { randomUUID } from 'node:crypto';
import express from 'express';
import { asyncHandler, HttpError, isoDate, money, parseId, text, userFrom } from './http.ts';
import type { WritePersistence } from './writePersistence.ts';

export function createMutationRouter(persistence: WritePersistence): express.Router {
  const router = express.Router();
  router.post('/properties/:propertyId/payments', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    const { tenantId, period, amount, date, method, ref } = req.body || {};
    if (!propertyId || !Number.isSafeInteger(tenantId) || tenantId <= 0 ||
        typeof period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !money(amount) || !isoDate(date) ||
        !['UPI', 'Cash', 'Bank transfer', 'Cheque', 'Other'].includes(method) ||
        (ref !== undefined && ref !== null && (typeof ref !== 'string' || ref.length > 200))) {
      throw new HttpError(400, 'Invalid payment details');
    }
    const receiptNo = `SD-${randomUUID()}`;
    const id = await persistence.recordPayment(user, propertyId, tenantId, period, amount, date, method, ref, receiptNo, req.ip);
    res.status(201).json({ id, receiptNo, message: 'Payment recorded successfully' });
  }));
  router.post('/properties/:propertyId/expenses', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    const { category, amount, date, note } = req.body || {};
    if (!propertyId || !text(category, 100) || !money(amount) || !isoDate(date) || !text(note, 1000)) {
      throw new HttpError(400, 'Invalid expense details');
    }
    const id = await persistence.addExpense(user, propertyId, category.trim(), amount, date, note.trim(), req.ip);
    res.status(201).json({ id, message: 'Expense recorded' });
  }));
  router.delete('/expenses/:id', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    if (!id) throw new HttpError(404, 'Expense not found');
    await persistence.deleteExpense(user, id, req.ip);
    res.json({ message: 'Expense deleted' });
  }));
  router.post('/properties/:propertyId/notices', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    const { title, message, priority = 'normal' } = req.body || {};
    if (!propertyId || !text(title, 200) || !text(message, 4000) || !['normal', 'high', 'urgent'].includes(priority)) {
      throw new HttpError(400, 'Invalid notice details');
    }
    const id = await persistence.postNotice(user, propertyId, title.trim(), message.trim(), priority, req.ip);
    res.status(201).json({ id, message: 'Notice posted' });
  }));
  router.put('/complaints/:id/status', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    const { status, resolutionNote } = req.body || {};
    if (!id || !['pending', 'in_progress', 'resolved'].includes(status) ||
        (resolutionNote !== undefined && (typeof resolutionNote !== 'string' || resolutionNote.length > 4000))) {
      throw new HttpError(400, 'Invalid complaint status');
    }
    await persistence.updateComplaint(user, id, status, resolutionNote ?? '', req.ip);
    res.json({ message: 'Complaint status updated' });
  }));
  router.post('/tenant/complaints', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const { title, description, category = 'General', priority = 'medium' } = req.body || {};
    if (user.role !== 'tenant') throw new HttpError(403, 'Tenant access only');
    if (!text(title, 200) || !text(description, 4000) || !text(category, 100) ||
        !['low', 'medium', 'high', 'urgent'].includes(priority)) throw new HttpError(400, 'Invalid complaint details');
    const id = await persistence.submitComplaint(user, title.trim(), description.trim(), category.trim(), priority, req.ip);
    res.status(201).json({ id, message: 'Complaint submitted' });
  }));
  router.post('/tenant/requests', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const { title, description, request_type: requestType, target_date: targetDate } = req.body || {};
    if (user.role !== 'tenant') throw new HttpError(403, 'Tenant access only');
    if (!text(title, 200) || !text(description, 4000) ||
        !['Bed Change', 'Room Change', 'Visitor', 'Move Out'].includes(requestType) ||
        (targetDate && !isoDate(targetDate))) throw new HttpError(400, 'Invalid request details');
    const id = await persistence.submitRequest(user, requestType, title.trim(), description.trim(), targetDate || null, req.ip);
    res.status(201).json({ id, message: 'Request submitted successfully' });
  }));
  return router;
}
