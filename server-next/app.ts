import express from 'express';
import { InvalidAccessToken, type Identity } from './identity.ts';
import { DuplicateRoomNumber, type BackendStorage } from './storage.ts';
import { isExpensePeriod, parseNewExpense, parseNewNotice, parseNewRoom } from './validation.ts';

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function logExpenseFailure(operation: string, error: unknown) {
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' &&
    /^[A-Z0-9]{5}$/.test(error.code) ? ` (database code ${error.code})` : '';
  console.error(`Unable to ${operation} expense${code}`);
}

export function createBackendApp(
  verifyToken: (token: string) => Promise<Identity>,
  storage?: BackendStorage,
  checkIdentity?: () => Promise<void>,
) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/ready', async (_req, res) => {
    if (!storage || !checkIdentity) {
      res.status(503).json({ error: 'Backend dependencies not configured' });
      return;
    }
    try {
      if (!await storage.isReady()) {
        res.status(503).json({ error: 'Database migration required' });
        return;
      }
      await checkIdentity();
      res.json({ status: 'ok' });
    } catch (error) {
      console.error('Backend readiness check failed:', error);
      res.status(503).json({ error: 'Database or identity provider unavailable' });
    }
  });
  app.use('/api', async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') || '');
    if (!match) {
      res.status(401).json({ error: 'Bearer access token required' });
      return;
    }
    try {
      res.locals.identity = await verifyToken(match[1]);
      next();
    } catch (error) {
      if (error instanceof InvalidAccessToken) {
        res.status(401).json({ error: 'Invalid access token' });
      } else {
        console.error('Identity verification unavailable:', error);
        res.status(503).json({ error: 'Identity verification unavailable' });
      }
    }
  });
  app.get('/api/session', (_req, res) => res.json(res.locals.identity));
  app.get('/api/properties', async (_req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      res.json(await storage.listProperties(identity.subject));
    } catch (error) {
      console.error('Unable to list properties:', error);
      res.status(503).json({ error: 'Unable to load properties' });
    }
  });
  app.get('/api/properties/:id', async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const property = await storage.findProperty(identity.subject, req.params.id);
      if (!property) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.json(property);
    } catch (error) {
      console.error('Unable to load property:', error);
      res.status(503).json({ error: 'Unable to load property' });
    }
  });
  app.get('/api/properties/:id/rooms', async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const rooms = await storage.listRooms(identity.subject, req.params.id);
      if (rooms === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.json(rooms);
    } catch (error) {
      console.error('Unable to list rooms:', error);
      res.status(503).json({ error: 'Unable to load rooms' });
    }
  });
  app.post('/api/properties/:id/rooms', express.json({ limit: '8kb' }), async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    const room = parseNewRoom(req.body);
    if (!room) {
      res.status(400).json({ error: 'Invalid room details' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const id = await storage.createRoom(identity.subject, req.params.id, room);
      if (id === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.status(201).json({ id, message: 'Room created successfully with beds' });
    } catch (error) {
      if (error instanceof DuplicateRoomNumber) {
        res.status(409).json({ error: 'Room number already exists in this property' });
        return;
      }
      console.error('Unable to create room:', error);
      res.status(503).json({ error: 'Unable to create room' });
    }
  });
  app.get('/api/properties/:id/expenses', async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    const period = req.query.period;
    if (period !== undefined && (typeof period !== 'string' || !isExpensePeriod(period))) {
      res.status(400).json({ error: 'Invalid expense period' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const expenses = await storage.listExpenses(identity.subject, req.params.id, period ?? null);
      if (expenses === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.json(expenses);
    } catch (error) {
      logExpenseFailure('list', error);
      res.status(503).json({ error: 'Unable to load expenses' });
    }
  });
  app.post('/api/properties/:id/expenses', express.json({ limit: '8kb' }), async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    const expense = parseNewExpense(req.body);
    if (!expense) {
      res.status(400).json({ error: 'Invalid expense details' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const id = await storage.createExpense(identity.subject, req.params.id, expense);
      if (id === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.status(201).json({ id, message: 'Expense recorded' });
    } catch (error) {
      logExpenseFailure('create', error);
      res.status(503).json({ error: 'Unable to create expense' });
    }
  });
  app.delete('/api/properties/:id/expenses/:expenseId', async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id) || !isUuid(req.params.expenseId)) {
      res.status(400).json({ error: 'Invalid property or expense ID' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const deleted = await storage.deleteExpense(identity.subject, req.params.id, req.params.expenseId);
      if (!deleted) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      res.status(204).end();
    } catch (error) {
      logExpenseFailure('delete', error);
      res.status(503).json({ error: 'Unable to delete expense' });
    }
  });
  app.get('/api/properties/:id/notices', async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const notices = await storage.listNotices(identity.subject, req.params.id);
      if (notices === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.json(notices);
    } catch (error) {
      console.error('Unable to list notices:', error);
      res.status(503).json({ error: 'Unable to load notices' });
    }
  });
  app.post('/api/properties/:id/notices', express.json({ limit: '24kb' }), async (req, res) => {
    if (!storage) {
      res.status(503).json({ error: 'Authorization store not configured' });
      return;
    }
    if (!isUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid property ID' });
      return;
    }
    const notice = parseNewNotice(req.body);
    if (!notice) {
      res.status(400).json({ error: 'Invalid notice details' });
      return;
    }
    try {
      const identity: Identity = res.locals.identity;
      const id = await storage.createNotice(identity.subject, req.params.id, notice);
      if (id === null) {
        res.status(404).json({ error: 'Property not found' });
        return;
      }
      res.status(201).json({ id, message: 'Notice posted' });
    } catch (error) {
      console.error('Unable to create notice:', error);
      res.status(503).json({ error: 'Unable to create notice' });
    }
  });
  app.use((_req, res) => res.status(404).json({ error: 'Route not available' }));
  return app;
}
