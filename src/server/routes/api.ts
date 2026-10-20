import { Router } from 'express';
import type { Request, Response } from 'express';
import { getDatabase } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  authenticateToken,
  requireRole,
  enforceFarmerSelfAccess,
  type AuthenticatedRequest,
} from '../auth.js';
import * as farmerService from '../services/farmerService.js';
import * as rateService from '../services/rateService.js';
import * as collectionService from '../services/collectionService.js';
import * as inventoryService from '../services/inventoryService.js';
import * as paymentService from '../services/paymentService.js';
import * as companyService from '../services/companyService.js';
import * as reportService from '../services/reportService.js';
import { predictMilkQuality } from '../services/mlService.js';
import { recordAuditLog } from '../services/auditService.js';
import type { User, MilkType } from '../types.js';

export const apiRouter = Router();

// ==========================================
// 1. PUBLIC & AUTHENTICATION ENDPOINTS
// ==========================================

// Check current session
apiRouter.get('/auth/session', (req: AuthenticatedRequest, res: Response) => {
  // If token is present, decode and return user
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else if (req.cookies && req.cookies.milkmetrics_session) {
    token = req.cookies.milkmetrics_session;
  }

  if (!token) {
    res.json({ authenticated: false, user: null });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.json({ authenticated: false, user: null });
    return;
  }

  const db = getDatabase();
  const user = db.prepare('SELECT id, username, full_name, role, farmer_id, is_active FROM users WHERE id = ?').get(payload.userId) as User | undefined;
  if (!user || user.is_active !== 1) {
    res.json({ authenticated: false, user: null });
    return;
  }

  res.json({ authenticated: true, user });
});

// Login
apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const db = getDatabase();
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim()) as User | undefined;

  if (!user) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (user.is_active !== 1) {
    res.status(403).json({ error: 'This account has been deactivated. Please contact an administrator.' });
    return;
  }

  const isValid = verifyPassword(password, user.password_hash);
  if (!isValid) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  // Update last login
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, user.id);

  // Issue session token
  const token = createSessionToken(user);

  res.cookie('milkmetrics_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  });

  recordAuditLog({
    action: 'USER_LOGIN',
    actorUsername: user.username,
    actorRole: user.role,
    targetType: 'users',
    targetId: String(user.id),
    details: 'User authenticated successfully',
    ipAddress: req.ip,
  });

  res.json({
    message: 'Login successful',
    token,
    user: {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      farmer_id: user.farmer_id,
    },
  });
});

// Logout
apiRouter.post('/auth/logout', (req: AuthenticatedRequest, res: Response) => {
  res.clearCookie('milkmetrics_session');
  if (req.user) {
    recordAuditLog({
      action: 'USER_LOGOUT',
      actorUsername: req.user.username,
      actorRole: req.user.role,
      targetType: 'users',
      targetId: String(req.user.userId),
      details: 'User logged out',
    });
  }
  res.json({ message: 'Logged out successfully' });
});

// Initial admin setup check & create (Only accessible if ZERO admins exist)
apiRouter.get('/auth/setup-status', (_req: Request, res: Response) => {
  const db = getDatabase();
  const count = (db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number }).count;
  res.json({ setupNeeded: count === 0 });
});

apiRouter.post('/auth/setup-admin', (req: Request, res: Response) => {
  const db = getDatabase();
  const count = (db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number }).count;
  if (count > 0) {
    res.status(403).json({ error: 'Initial administrator is already provisioned. Initial setup is disabled.' });
    return;
  }

  const { username, password, fullName } = req.body;
  if (!username || !password || !fullName || password.length < 8) {
    res.status(400).json({ error: 'Username, full name, and minimum 8-character password are required.' });
    return;
  }

  const now = new Date().toISOString();
  const passHash = hashPassword(password);
  db.prepare(`
    INSERT INTO users (username, password_hash, full_name, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, 'admin', 1, ?, ?)
  `).run(username.trim(), passHash, fullName.trim(), now, now);

  res.json({ message: 'Administrator account provisioned successfully. You may now log in.' });
});

// Public landing page statistics (derived from actual database records)
apiRouter.get('/public/stats', (_req: Request, res: Response) => {
  const db = getDatabase();
  const farmersCount = (db.prepare('SELECT COUNT(*) as count FROM farmers WHERE is_active = 1').get() as { count: number }).count;
  const companiesCount = (db.prepare('SELECT COUNT(*) as count FROM companies WHERE is_active = 1').get() as { count: number }).count;
  const collectionStats = db.prepare(`
    SELECT 
      COALESCE(SUM(measured_quantity), 0) as total_litres,
      COUNT(*) as total_collections
    FROM collections
  `).get() as { total_litres: number; total_collections: number };

  res.json({
    registeredFarmers: farmersCount,
    partnerCompanies: companiesCount,
    totalLitresTracked: Math.round(collectionStats.total_litres * 100) / 100,
    totalCollections: collectionStats.total_collections,
    centerCode: 'CC-PUNE-01',
    demonstrationDataNotice: 'Verified records sourced from live database.',
  });
});

// Public enquiry submission
apiRouter.post('/public/enquiry', (req: Request, res: Response) => {
  const { name, contact, category, message } = req.body;
  if (!name || !contact || !message) {
    res.status(400).json({ error: 'Name, contact detail, and message are required.' });
    return;
  }

  const db = getDatabase();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO enquiries (name, contact, category, message, status, created_at)
    VALUES (?, ?, ?, ?, 'new', ?)
  `).run(name.trim(), contact.trim(), category || 'General', message.trim(), now);

  res.json({ message: 'Thank you for contacting MilkMetrics. Our operations team will reach out shortly.' });
});

// ==========================================
// 2. FARMERS MODULE
// ==========================================

apiRouter.get('/farmers', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, village, isActive, page, limit } = req.query;
    const result = farmerService.listFarmers({
      search: search ? String(search) : undefined,
      village: village ? String(village) : undefined,
      isActive: isActive !== undefined ? isActive === 'true' : undefined,
      page: page ? parseInt(String(page), 10) : 1,
      limit: limit ? parseInt(String(limit), 10) : 20,
    });
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/farmers', authenticateToken, requireRole(['admin', 'operator']), (req: AuthenticatedRequest, res: Response) => {
  try {
    const farmer = farmerService.createFarmer({
      fullName: req.body.fullName,
      mobileNumber: req.body.mobileNumber,
      address: req.body.address,
      village: req.body.village,
      taluka: req.body.taluka,
      district: req.body.district,
      state: req.body.state,
      pinCode: req.body.pinCode,
      emergencyContact: req.body.emergencyContact,
      notes: req.body.notes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(farmer);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/farmers/:id', authenticateToken, enforceFarmerSelfAccess, (req: AuthenticatedRequest, res: Response) => {
  const farmer = farmerService.getFarmerById(req.params.id);
  if (!farmer) {
    res.status(404).json({ error: `Farmer ${req.params.id} not found.` });
    return;
  }
  const summary = farmerService.getFarmerFinancialSummary(req.params.id);
  res.json({ ...farmer, financial_summary: summary });
});

apiRouter.patch('/farmers/:id', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = farmerService.updateFarmer(req.params.id, req.body, req.user!.username, req.user!.role);
    res.json(updated);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/farmers/:id/collections', authenticateToken, enforceFarmerSelfAccess, (req: AuthenticatedRequest, res: Response) => {
  const result = collectionService.listCollections({
    farmerId: req.params.id,
    limit: 100,
  });
  res.json(result.collections);
});

apiRouter.get('/farmers/:id/payments', authenticateToken, enforceFarmerSelfAccess, (req: AuthenticatedRequest, res: Response) => {
  const payments = paymentService.listFarmerPayments({
    farmerId: req.params.id,
    limit: 100,
  });
  res.json(payments);
});

apiRouter.get('/farmers/:id/statement', authenticateToken, enforceFarmerSelfAccess, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { startDate, endDate } = req.query;
    const stmt = paymentService.getFarmerStatement(
      req.params.id,
      startDate ? String(startDate) : undefined,
      endDate ? String(endDate) : undefined
    );
    res.json(stmt);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 3. PROCUREMENT RATES MODULE
// ==========================================

apiRouter.get('/procurement-rates', authenticateToken, (_req: Request, res: Response) => {
  const rates = rateService.getAllRates();
  res.json(rates);
});

apiRouter.post('/procurement-rates', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { milkType, ratePerLitre, effectiveFrom, effectiveTo, reason } = req.body;
    if (!milkType || !ratePerLitre || !effectiveFrom) {
      res.status(400).json({ error: 'Milk type, rate per litre, and effective date are required.' });
      return;
    }
    const created = rateService.setProcurementRate({
      milkType,
      ratePerLitre: parseFloat(ratePerLitre),
      effectiveFrom,
      effectiveTo,
      changedBy: req.user!.username,
      actorRole: req.user!.role,
      reason: reason || 'Rate adjustment',
    });
    res.status(201).json(created);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 4. DAILY MILK COLLECTIONS & QUALITY MODULE
// ==========================================

apiRouter.get('/collections', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  try {
    // If user is farmer, restrict to their own farmerId
    let farmerId = req.query.farmerId ? String(req.query.farmerId) : undefined;
    if (req.user!.role === 'farmer') {
      farmerId = req.user!.farmerId || undefined;
    }

    const result = collectionService.listCollections({
      farmerId,
      status: req.query.status ? String(req.query.status) : undefined,
      shift: req.query.shift ? String(req.query.shift) : undefined,
      milkType: req.query.milkType ? String(req.query.milkType) : undefined,
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      page: req.query.page ? parseInt(String(req.query.page), 10) : 1,
      limit: req.query.limit ? parseInt(String(req.query.limit), 10) : 25,
    });
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/collections', authenticateToken, requireRole(['admin', 'operator']), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { farmerId, shift, milkType, measuredQuantity, collectionDate, collectionTime, notes, autoQuality } = req.body;
    const col = collectionService.createCollection({
      farmerId,
      shift,
      milkType,
      measuredQuantity: parseFloat(measuredQuantity),
      collectionDate,
      collectionTime,
      notes,
      operatorUsername: req.user!.username,
      operatorRole: req.user!.role,
      autoQuality,
    });
    res.status(201).json(col);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/collections/:id', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  const col = collectionService.getCollectionById(req.params.id);
  if (!col) {
    res.status(404).json({ error: `Collection ${req.params.id} not found.` });
    return;
  }
  // If farmer, check ownership
  if (req.user!.role === 'farmer' && col.farmer_id !== req.user!.farmerId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json(col);
});

apiRouter.post('/collections/:id/quality', authenticateToken, requireRole(['admin', 'operator']), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { ph, temperature, fatPercentage, snf, tasteResult, odourResult, turbidity, colour, decision, rejectionReason } = req.body;
    if (!decision) {
      res.status(400).json({ error: 'Quality decision (accepted, rejected, pending) is required.' });
      return;
    }
    const test = collectionService.saveQualityTest({
      collectionId: req.params.id,
      ph: ph !== undefined && ph !== '' ? parseFloat(ph) : null,
      temperature: temperature !== undefined && temperature !== '' ? parseFloat(temperature) : null,
      fatPercentage: fatPercentage !== undefined && fatPercentage !== '' ? parseFloat(fatPercentage) : null,
      snf: snf !== undefined && snf !== '' ? parseFloat(snf) : null,
      tasteResult,
      odourResult,
      turbidity,
      colour,
      decision,
      rejectionReason,
      testerUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.json(test);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Advisory ML quality evaluation endpoint
apiRouter.post('/ml/predict', authenticateToken, (req: Request, res: Response) => {
  const { milkType, ph, temperature, fatPercentage, snf, tasteResult, odourResult, turbidity, colour } = req.body;
  const result = predictMilkQuality({
    milkType: milkType || 'Cow',
    ph: ph ? parseFloat(ph) : undefined,
    temperature: temperature ? parseFloat(temperature) : undefined,
    fatPercentage: fatPercentage ? parseFloat(fatPercentage) : undefined,
    snf: snf ? parseFloat(snf) : undefined,
    tasteResult,
    odourResult,
    turbidity,
    colour,
  });
  res.json(result);
});

// ==========================================
// 5. INVENTORY & BATCHES MODULE
// ==========================================

apiRouter.get('/inventory/summary', authenticateToken, (_req: Request, res: Response) => {
  const summary = inventoryService.getInventorySummary();
  res.json(summary);
});

apiRouter.get('/inventory/batches', authenticateToken, (req: Request, res: Response) => {
  const { status, milkType } = req.query;
  const batches = inventoryService.listBatches({
    status: status ? String(status) : undefined,
    milkType: milkType ? String(milkType) : undefined,
  });
  res.json(batches);
});

apiRouter.get('/inventory/movements', authenticateToken, (req: Request, res: Response) => {
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
  const movements = inventoryService.listMovements(limit);
  res.json(movements);
});

apiRouter.post('/inventory/adjustments', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { batchId, adjustmentType, quantity, reason } = req.body;
    if (!batchId || !adjustmentType || !quantity || !reason) {
      res.status(400).json({ error: 'Batch ID, adjustment type (gain/loss), quantity, and reason are required.' });
      return;
    }
    const updated = inventoryService.adjustInventory({
      batchId,
      adjustmentType,
      quantity: parseFloat(quantity),
      reason,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.json(updated);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 6. FARMER PAYMENTS MODULE
// ==========================================

apiRouter.get('/payments', authenticateToken, (req: AuthenticatedRequest, res: Response) => {
  let farmerId = req.query.farmerId ? String(req.query.farmerId) : undefined;
  if (req.user!.role === 'farmer') {
    farmerId = req.user!.farmerId || undefined;
  }
  const payments = paymentService.listFarmerPayments({
    farmerId,
    status: req.query.status ? String(req.query.status) : undefined,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
  });
  res.json(payments);
});

apiRouter.post('/payments', authenticateToken, requireRole(['admin']), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { farmerId, amount, paymentMethod, paymentDate, transactionReference, notes } = req.body;
    const payment = paymentService.createFarmerPayment({
      farmerId,
      amount: parseFloat(amount),
      paymentMethod,
      paymentDate,
      transactionReference,
      notes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(payment);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 7. COMPANIES & DISTRIBUTION MODULE
// ==========================================

apiRouter.get('/companies', authenticateToken, requireRole(['admin', 'operator']), (_req: Request, res: Response) => {
  const companies = companyService.listCompanies();
  res.json(companies);
});

apiRouter.post('/companies', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const comp = companyService.createCompany({
      companyName: req.body.companyName,
      contactPerson: req.body.contactPerson,
      phoneNumber: req.body.phoneNumber,
      email: req.body.email,
      address: req.body.address,
      city: req.body.city,
      state: req.body.state,
      gstin: req.body.gstin,
      paymentTerms: req.body.paymentTerms,
      notes: req.body.notes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(comp);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const comp = companyService.getCompanyById(req.params.id);
  if (!comp) {
    res.status(404).json({ error: `Company ${req.params.id} not found.` });
    return;
  }
  res.json(comp);
});

apiRouter.get('/companies/:id/orders', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const orders = companyService.listCompanyOrders(req.params.id);
  res.json(orders);
});

apiRouter.get('/orders', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
  const orders = companyService.listCompanyOrders(companyId);
  res.json(orders);
});

apiRouter.get('/companies/orders', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
  const orders = companyService.listCompanyOrders(companyId);
  res.json(orders);
});

apiRouter.post('/companies/:id/orders', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { milkType, orderedQuantity, sellingRate, orderDate, expectedDeliveryDate, dispatchImmediately, batchId, vehicleNumber, dispatchNotes } = req.body;
    const order = companyService.createCompanyOrder({
      companyId: req.params.id,
      milkType,
      orderedQuantity: parseFloat(orderedQuantity),
      sellingRate: parseFloat(sellingRate),
      orderDate,
      expectedDeliveryDate,
      dispatchImmediately: Boolean(dispatchImmediately),
      batchId,
      vehicleNumber,
      dispatchNotes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(order);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/orders', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { companyId, milkType, orderedQuantity, sellingRate, orderDate, expectedDeliveryDate, dispatchImmediately, batchId, vehicleNumber, dispatchNotes } = req.body;
    if (!companyId) {
      res.status(400).json({ error: 'Company ID is required.' });
      return;
    }
    const order = companyService.createCompanyOrder({
      companyId,
      milkType,
      orderedQuantity: parseFloat(orderedQuantity),
      sellingRate: parseFloat(sellingRate),
      orderDate,
      expectedDeliveryDate,
      dispatchImmediately: Boolean(dispatchImmediately),
      batchId,
      vehicleNumber,
      dispatchNotes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(order);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id/deliveries', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const deliveries = companyService.listDeliveries(req.params.id);
  res.json(deliveries);
});

apiRouter.get('/deliveries', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
  const deliveries = companyService.listDeliveries(companyId);
  res.json(deliveries);
});

apiRouter.post('/companies/:id/deliveries', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { orderId, batchId, deliveredQuantity, deliveryDate, vehicleNumber, dispatchNotes } = req.body;
    const result = companyService.createDeliveryAndInvoice({
      orderId,
      batchId,
      deliveredQuantity: parseFloat(deliveredQuantity),
      deliveryDate,
      vehicleNumber,
      dispatchNotes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/deliveries', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { orderId, batchId, deliveredQuantity, deliveryDate, vehicleNumber, dispatchNotes } = req.body;
    const result = companyService.createDeliveryAndInvoice({
      orderId,
      batchId,
      deliveredQuantity: parseFloat(deliveredQuantity),
      deliveryDate,
      vehicleNumber,
      dispatchNotes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id/invoices', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const invoices = companyService.listInvoices(req.params.id);
  res.json(invoices);
});

apiRouter.get('/invoices', authenticateToken, requireRole(['admin', 'operator']), (_req: Request, res: Response) => {
  const invoices = companyService.listInvoices();
  res.json(invoices);
});

apiRouter.post('/companies/:id/receipts', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { invoiceNumber, amount, paymentMethod, paymentDate, referenceNumber, notes } = req.body;
    const receipt = companyService.recordCompanyReceipt({
      invoiceNumber,
      amount: parseFloat(amount),
      paymentMethod,
      paymentDate,
      referenceNumber,
      notes,
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
    });
    res.status(201).json(receipt);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id/receipts', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const receipts = companyService.listCompanyReceipts(req.params.id);
  res.json(receipts);
});

// ==========================================
// 8. EXPENSES MODULE
// ==========================================

apiRouter.get('/expenses', authenticateToken, requireRole('admin'), (_req: Request, res: Response) => {
  const db = getDatabase();
  const expenses = db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC').all();
  res.json(expenses);
});

apiRouter.post('/expenses', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { expenseDate, category, amount, description, paymentMethod, reference } = req.body;
    if (!category || !amount || !description) {
      res.status(400).json({ error: 'Category, amount, and description are required.' });
      return;
    }
    const db = getDatabase();
    const expenseId = `EXP-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const eDate = expenseDate || now.split('T')[0];

    db.prepare(`
      INSERT INTO expenses (expense_id, expense_date, category, amount, description, payment_method, reference, recorded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      expenseId,
      eDate,
      category,
      parseFloat(amount),
      description.trim(),
      paymentMethod || 'Bank Transfer',
      reference || null,
      req.user!.username,
      now
    );

    recordAuditLog({
      action: 'EXPENSE_RECORDED',
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
      targetType: 'expenses',
      targetId: expenseId,
      details: { category, amount, description }
    });

    res.status(201).json({ message: 'Expense recorded successfully', expenseId });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 9. REPORTS & AUDIT LOGS MODULE
// ==========================================

apiRouter.get('/reports/overview', authenticateToken, (_req: Request, res: Response) => {
  const metrics = reportService.getDashboardOverviewMetrics();
  res.json(metrics);
});

apiRouter.get('/reports/traceability', authenticateToken, requireRole(['admin', 'operator']), (req: Request, res: Response) => {
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 25;
  const rows = reportService.getFullTraceabilityReport(limit);
  res.json(rows);
});

apiRouter.get('/audit-logs', authenticateToken, requireRole('admin'), (req: Request, res: Response) => {
  const db = getDatabase();
  const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit);
  res.json(logs);
});

// ==========================================
// 10. USER MANAGEMENT & SETTINGS
// ==========================================

apiRouter.get('/users', authenticateToken, requireRole('admin'), (_req: Request, res: Response) => {
  const db = getDatabase();
  const users = db.prepare('SELECT id, username, full_name, role, farmer_id, is_active, created_at, last_login_at FROM users ORDER BY id ASC').all();
  res.json(users);
});

apiRouter.post('/users', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const { username, password, fullName, role, farmerId } = req.body;
    if (!username || !password || !fullName || !role) {
      res.status(400).json({ error: 'Username, password, full name, and role are required.' });
      return;
    }
    if (role === 'farmer' && !farmerId) {
      res.status(400).json({ error: 'Farmer ID is required when creating a farmer portal user.' });
      return;
    }

    const db = getDatabase();
    // Check if farmerId already linked
    if (farmerId) {
      const existingLink = db.prepare('SELECT username FROM users WHERE farmer_id = ?').get(farmerId) as { username: string } | undefined;
      if (existingLink) {
        res.status(400).json({ error: `Farmer ${farmerId} is already linked to user '${existingLink.username}'.` });
        return;
      }
    }

    const now = new Date().toISOString();
    const passHash = hashPassword(password);
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, farmer_id, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(username.trim(), passHash, fullName.trim(), role, farmerId || null, now, now);

    recordAuditLog({
      action: 'USER_CREATED',
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
      targetType: 'users',
      targetId: username.trim(),
      details: { role, farmerId }
    });

    res.status(201).json({ message: 'User created successfully' });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/settings', authenticateToken, (_req: Request, res: Response) => {
  const db = getDatabase();
  const rows = db.prepare('SELECT key, value, updated_at FROM system_settings').all() as { key: string; value: string; updated_at: string }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json(settings);
});

apiRouter.post('/settings', authenticateToken, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const db = getDatabase();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  for (const [key, value] of Object.entries(req.body)) {
    if (typeof value === 'string') {
      upsert.run(key, value, now);
    }
  }

  recordAuditLog({
    action: 'SETTINGS_UPDATED',
    actorUsername: req.user!.username,
    actorRole: req.user!.role,
    targetType: 'system_settings',
    targetId: 'all',
    details: req.body
  });

  res.json({ message: 'Settings saved successfully' });
});
