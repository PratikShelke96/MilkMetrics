import { Router } from 'express';
import type { Request, Response } from 'express';
import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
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
import type { User } from '../types.js';

export const apiRouter = Router();

// ==========================================
// 1. PUBLIC & AUTHENTICATION ENDPOINTS
// ==========================================

apiRouter.get('/auth/session', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let token: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (req.cookies && (req.cookies.dhaara_session || req.cookies.milkmetrics_session)) {
      token = req.cookies.dhaara_session || req.cookies.milkmetrics_session;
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

    const supabase = getSupabaseClient();
    const { data: user, error } = await supabase
      .from('users')
      .select('id, username, full_name, role, farmer_id, is_active')
      .eq('id', payload.userId)
      .maybeSingle();

    if (error || !user || user.is_active !== 1) {
      res.json({ authenticated: false, user: null });
      return;
    }

    res.json({ authenticated: true, user });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const supabase = getSupabaseClient();
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username.trim())
      .maybeSingle();

    throwIfSupabaseError(error, 'Failed querying user during login');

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

    const now = new Date().toISOString();
    await supabase.from('users').update({ last_login_at: now }).eq('id', user.id);

    const typedUser = user as User;
    const token = createSessionToken(typedUser);

    res.cookie('dhaara_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    });

    await recordAuditLog({
      action: 'USER_LOGIN',
      actorUsername: typedUser.username,
      actorRole: typedUser.role,
      targetType: 'users',
      targetId: String(typedUser.id),
      details: 'User authenticated successfully',
      ipAddress: req.ip,
    });

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: typedUser.id,
        username: typedUser.username,
        full_name: typedUser.full_name,
        role: typedUser.role,
        farmer_id: typedUser.farmer_id,
      },
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/auth/logout', async (req: AuthenticatedRequest, res: Response) => {
  res.clearCookie('dhaara_session');
  res.clearCookie('milkmetrics_session');
  if (req.user) {
    await recordAuditLog({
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

apiRouter.get('/auth/setup-status', async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const { count, error } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'admin');

    throwIfSupabaseError(error, 'Failed checking admin setup status');
    res.json({ setupNeeded: (count ?? 0) === 0 });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/auth/setup-admin', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const { count, error: countErr } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'admin');

    throwIfSupabaseError(countErr, 'Failed checking admin count');

    if ((count ?? 0) > 0) {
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
    const { error: insertErr } = await supabase.from('users').insert({
      username: username.trim(),
      password_hash: passHash,
      full_name: fullName.trim(),
      role: 'admin',
      is_active: 1,
      created_at: now,
      updated_at: now,
    });

    throwIfSupabaseError(insertErr, 'Failed creating initial admin');

    res.json({ message: 'Administrator account provisioned successfully. You may now log in.' });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/public/stats', async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const [
      { count: farmersCount, error: fErr },
      { count: companiesCount, error: cErr },
      { data: collections, error: colErr },
    ] = await Promise.all([
      supabase.from('farmers').select('*', { count: 'exact', head: true }).eq('is_active', 1),
      supabase.from('companies').select('*', { count: 'exact', head: true }).eq('is_active', 1),
      supabase.from('collections').select('measured_quantity'),
    ]);

    throwIfSupabaseError(fErr, 'Failed fetching farmers count');
    throwIfSupabaseError(cErr, 'Failed fetching companies count');
    throwIfSupabaseError(colErr, 'Failed fetching collections volume');

    const totalLitres = (collections ?? []).reduce(
      (sum, row) => sum + Number(row.measured_quantity || 0),
      0
    );

    res.json({
      registeredFarmers: farmersCount ?? 0,
      partnerCompanies: companiesCount ?? 0,
      totalLitresTracked: Math.round(totalLitres * 100) / 100,
      totalCollections: (collections ?? []).length,
      centerCode: 'CC-PUNE-01',
      demonstrationDataNotice: 'Verified records sourced from live Supabase database.',
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/public/enquiry', async (req: Request, res: Response) => {
  try {
    const { name, contact, category, message } = req.body;
    if (!name || !contact || !message) {
      res.status(400).json({ error: 'Name, contact detail, and message are required.' });
      return;
    }

    const supabase = getSupabaseClient();
    const now = new Date().toISOString();
    const { error } = await supabase.from('enquiries').insert({
      name: name.trim(),
      contact: contact.trim(),
      category: category || 'General',
      message: message.trim(),
      status: 'new',
      created_at: now,
    });

    throwIfSupabaseError(error, 'Failed submitting enquiry');

    res.json({ message: 'Thank you for contacting Dhaara. Our operations team will reach out shortly.' });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 2. FARMERS MODULE
// ==========================================

apiRouter.get('/farmers', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, village, isActive, page, limit } = req.query;
    const result = await farmerService.listFarmers({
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

apiRouter.post('/farmers', authenticateToken, requireRole(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const farmer = await farmerService.createFarmer({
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

apiRouter.get('/farmers/:id', authenticateToken, enforceFarmerSelfAccess, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const farmer = await farmerService.getFarmerById(req.params.id);
    if (!farmer) {
      res.status(404).json({ error: `Farmer ${req.params.id} not found.` });
      return;
    }
    const summary = await farmerService.getFarmerFinancialSummary(req.params.id);
    res.json({ ...farmer, financial_summary: summary });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.patch('/farmers/:id', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = await farmerService.updateFarmer(req.params.id, req.body, req.user!.username, req.user!.role);
    res.json(updated);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/farmers/:id/collections', authenticateToken, enforceFarmerSelfAccess, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await collectionService.listCollections({
      farmerId: req.params.id,
      limit: 100,
    });
    res.json(result.collections);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/farmers/:id/payments', authenticateToken, enforceFarmerSelfAccess, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const payments = await paymentService.listFarmerPayments({
      farmerId: req.params.id,
      limit: 100,
    });
    res.json(payments);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/farmers/:id/statement', authenticateToken, enforceFarmerSelfAccess, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { startDate, endDate } = req.query;
    const stmt = await paymentService.getFarmerStatement(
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

apiRouter.get('/procurement-rates', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const rates = await rateService.getAllRates();
    res.json(rates);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/procurement-rates', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { milkType, ratePerLitre, effectiveFrom, effectiveTo, reason } = req.body;
    if (!milkType || !ratePerLitre || !effectiveFrom) {
      res.status(400).json({ error: 'Milk type, rate per litre, and effective date are required.' });
      return;
    }
    const created = await rateService.setProcurementRate({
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

apiRouter.get('/collections', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    let farmerId = req.query.farmerId ? String(req.query.farmerId) : undefined;
    if (req.user!.role === 'farmer') {
      farmerId = req.user!.farmerId || undefined;
    }

    const result = await collectionService.listCollections({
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

apiRouter.post('/collections', authenticateToken, requireRole(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { farmerId, shift, milkType, measuredQuantity, collectionDate, collectionTime, notes, autoQuality } = req.body;
    const col = await collectionService.createCollection({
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

apiRouter.get('/collections/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const col = await collectionService.getCollectionById(req.params.id);
    if (!col) {
      res.status(404).json({ error: `Collection ${req.params.id} not found.` });
      return;
    }
    if (req.user!.role === 'farmer' && col.farmer_id !== req.user!.farmerId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json(col);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/collections/:id/quality', authenticateToken, requireRole(['admin', 'operator']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { ph, temperature, fatPercentage, snf, tasteResult, odourResult, turbidity, colour, decision, rejectionReason } = req.body;
    if (!decision) {
      res.status(400).json({ error: 'Quality decision (accepted, rejected, pending) is required.' });
      return;
    }
    const test = await collectionService.saveQualityTest({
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

apiRouter.get('/inventory/summary', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const summary = await inventoryService.getInventorySummary();
    res.json(summary);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/inventory/batches', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { status, milkType } = req.query;
    const batches = await inventoryService.listBatches({
      status: status ? String(status) : undefined,
      milkType: milkType ? String(milkType) : undefined,
    });
    res.json(batches);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/inventory/movements', authenticateToken, async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
    const movements = await inventoryService.listMovements(limit);
    res.json(movements);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/inventory/adjustments', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { batchId, adjustmentType, quantity, reason } = req.body;
    if (!batchId || !adjustmentType || !quantity || !reason) {
      res.status(400).json({ error: 'Batch ID, adjustment type (gain/loss), quantity, and reason are required.' });
      return;
    }
    const updated = await inventoryService.adjustInventory({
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

apiRouter.get('/payments', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    let farmerId = req.query.farmerId ? String(req.query.farmerId) : undefined;
    if (req.user!.role === 'farmer') {
      farmerId = req.user!.farmerId || undefined;
    }
    const payments = await paymentService.listFarmerPayments({
      farmerId,
      status: req.query.status ? String(req.query.status) : undefined,
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    });
    res.json(payments);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/payments', authenticateToken, requireRole(['admin']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { farmerId, amount, paymentMethod, paymentDate, transactionReference, notes } = req.body;
    const payment = await paymentService.createFarmerPayment({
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

apiRouter.get('/companies', authenticateToken, requireRole(['admin', 'operator']), async (_req: Request, res: Response) => {
  try {
    const companies = await companyService.listCompanies();
    res.json(companies);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/companies', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const comp = await companyService.createCompany({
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

apiRouter.get('/companies/orders', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
    const orders = await companyService.listCompanyOrders(companyId);
    res.json(orders);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const comp = await companyService.getCompanyById(req.params.id);
    if (!comp) {
      res.status(404).json({ error: `Company ${req.params.id} not found.` });
      return;
    }
    res.json(comp);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/companies/:id/orders', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const orders = await companyService.listCompanyOrders(req.params.id);
    res.json(orders);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/orders', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
    const orders = await companyService.listCompanyOrders(companyId);
    res.json(orders);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/companies/:id/orders', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { milkType, orderedQuantity, sellingRate, orderDate, expectedDeliveryDate, dispatchImmediately, batchId, vehicleNumber, dispatchNotes } = req.body;
    const order = await companyService.createCompanyOrder({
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

apiRouter.post('/orders', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { companyId, milkType, orderedQuantity, sellingRate, orderDate, expectedDeliveryDate, dispatchImmediately, batchId, vehicleNumber, dispatchNotes } = req.body;
    if (!companyId) {
      res.status(400).json({ error: 'Company ID is required.' });
      return;
    }
    const order = await companyService.createCompanyOrder({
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

apiRouter.get('/companies/:id/deliveries', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const deliveries = await companyService.listDeliveries(req.params.id);
    res.json(deliveries);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/deliveries', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const companyId = req.query.companyId ? String(req.query.companyId) : undefined;
    const deliveries = await companyService.listDeliveries(companyId);
    res.json(deliveries);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/companies/:id/deliveries', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { orderId, batchId, deliveredQuantity, deliveryDate, vehicleNumber, dispatchNotes } = req.body;
    const result = await companyService.createDeliveryAndInvoice({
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

apiRouter.post('/deliveries', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { orderId, batchId, deliveredQuantity, deliveryDate, vehicleNumber, dispatchNotes } = req.body;
    const result = await companyService.createDeliveryAndInvoice({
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

apiRouter.get('/companies/:id/invoices', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const invoices = await companyService.listInvoices(req.params.id);
    res.json(invoices);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/invoices', authenticateToken, requireRole(['admin', 'operator']), async (_req: Request, res: Response) => {
  try {
    const invoices = await companyService.listInvoices();
    res.json(invoices);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/companies/:id/receipts', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { invoiceNumber, amount, paymentMethod, paymentDate, referenceNumber, notes } = req.body;
    const receipt = await companyService.recordCompanyReceipt({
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

apiRouter.get('/companies/:id/receipts', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const receipts = await companyService.listCompanyReceipts(req.params.id);
    res.json(receipts);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 8. EXPENSES MODULE
// ==========================================

apiRouter.get('/expenses', authenticateToken, requireRole('admin'), async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const { data: expenses, error } = await supabase
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('id', { ascending: false });

    throwIfSupabaseError(error, 'Failed listing expenses');
    res.json(expenses ?? []);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/expenses', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { expenseDate, category, amount, description, paymentMethod, reference } = req.body;
    if (!category || !amount || !description) {
      res.status(400).json({ error: 'Category, amount, and description are required.' });
      return;
    }

    const supabase = getSupabaseClient();
    const expenseId = `EXP-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const eDate = expenseDate || now.split('T')[0];

    const { error } = await supabase.from('expenses').insert({
      expense_id: expenseId,
      expense_date: eDate,
      category,
      amount: parseFloat(amount),
      description: description.trim(),
      payment_method: paymentMethod || 'Bank Transfer',
      reference: reference || null,
      recorded_by: req.user!.username,
      created_at: now,
    });

    throwIfSupabaseError(error, 'Failed recording expense');

    await recordAuditLog({
      action: 'EXPENSE_RECORDED',
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
      targetType: 'expenses',
      targetId: expenseId,
      details: { category, amount, description },
    });

    res.status(201).json({ message: 'Expense recorded successfully', expenseId });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 9. REPORTS & AUDIT LOGS MODULE
// ==========================================

apiRouter.get('/reports/overview', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const metrics = await reportService.getDashboardOverviewMetrics();
    res.json(metrics);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/reports/traceability', authenticateToken, requireRole(['admin', 'operator']), async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 25;
    const rows = await reportService.getFullTraceabilityReport(limit);
    res.json(rows);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/audit-logs', authenticateToken, requireRole('admin'), async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 50;
    const { data: logs, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('id', { ascending: false })
      .limit(limit);

    throwIfSupabaseError(error, 'Failed fetching audit logs');
    res.json(logs ?? []);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// 10. USER MANAGEMENT & SETTINGS
// ==========================================

apiRouter.get('/users', authenticateToken, requireRole('admin'), async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const { data: users, error } = await supabase
      .from('users')
      .select('id, username, full_name, role, farmer_id, is_active, created_at, last_login_at')
      .order('id', { ascending: true });

    throwIfSupabaseError(error, 'Failed listing users');
    res.json(users ?? []);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/users', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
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

    const supabase = getSupabaseClient();
    if (farmerId) {
      const { data: existingLink, error: linkErr } = await supabase
        .from('users')
        .select('username')
        .eq('farmer_id', farmerId)
        .maybeSingle();

      throwIfSupabaseError(linkErr, 'Failed checking farmer user link');
      if (existingLink) {
        res.status(400).json({ error: `Farmer ${farmerId} is already linked to user '${existingLink.username}'.` });
        return;
      }
    }

    const now = new Date().toISOString();
    const passHash = hashPassword(password);
    const { error: insertErr } = await supabase.from('users').insert({
      username: username.trim(),
      password_hash: passHash,
      full_name: fullName.trim(),
      role,
      farmer_id: farmerId || null,
      is_active: 1,
      created_at: now,
      updated_at: now,
    });

    throwIfSupabaseError(insertErr, 'Failed creating user');

    await recordAuditLog({
      action: 'USER_CREATED',
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
      targetType: 'users',
      targetId: username.trim(),
      details: { role, farmerId },
    });

    res.status(201).json({ message: 'User created successfully' });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/settings', authenticateToken, async (_req: Request, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const { data: rows, error } = await supabase
      .from('system_settings')
      .select('key, value, updated_at');

    throwIfSupabaseError(error, 'Failed fetching settings');
    const settings: Record<string, string> = {};
    for (const r of rows ?? []) settings[r.key] = r.value;
    res.json(settings);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/settings', authenticateToken, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const supabase = getSupabaseClient();
    const now = new Date().toISOString();
    const entries = Object.entries(req.body)
      .filter(([, value]) => typeof value === 'string')
      .map(([key, value]) => ({ key, value: value as string, updated_at: now }));

    if (entries.length > 0) {
      const { error } = await supabase
        .from('system_settings')
        .upsert(entries, { onConflict: 'key' });

      throwIfSupabaseError(error, 'Failed saving settings');
    }

    await recordAuditLog({
      action: 'SETTINGS_UPDATED',
      actorUsername: req.user!.username,
      actorRole: req.user!.role,
      targetType: 'system_settings',
      targetId: 'all',
      details: req.body,
    });

    res.json({ message: 'Settings saved successfully' });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});
