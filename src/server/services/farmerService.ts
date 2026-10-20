import { getDatabase } from '../db.js';
import type { Farmer } from '../types.js';
import { recordAuditLog } from './auditService.js';

export function generateNextFarmerId(): string {
  const db = getDatabase();
  const row = db.prepare('SELECT farmer_id FROM farmers ORDER BY id DESC LIMIT 1').get() as { farmer_id: string } | undefined;
  if (!row || !row.farmer_id) {
    return 'FMR-00001';
  }
  const match = row.farmer_id.match(/FMR-(\d+)/);
  if (match && match[1]) {
    const nextNum = parseInt(match[1], 10) + 1;
    return `FMR-${String(nextNum).padStart(5, '0')}`;
  }
  return `FMR-${Date.now().toString().slice(-5)}`;
}

export interface FarmerFilters {
  search?: string;
  village?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
}

export function listFarmers(filters: FarmerFilters = {}): { farmers: (Farmer & { outstanding_balance: number; total_accepted_litres: number; total_collections: number })[]; total: number; page: number; limit: number } {
  const db = getDatabase();
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(100, filters.limit || 20));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.search) {
    conditions.push('(full_name LIKE ? OR farmer_id LIKE ? OR mobile_number LIKE ?)');
    const searchTerm = `%${filters.search.trim()}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  if (filters.village) {
    conditions.push('village LIKE ?');
    params.push(`%${filters.village.trim()}%`);
  }

  if (filters.isActive !== undefined) {
    conditions.push('is_active = ?');
    params.push(filters.isActive ? 1 : 0);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = db.prepare(`SELECT COUNT(*) as count FROM farmers ${whereClause}`).get(...params) as { count: number };
  const total = countRow.count;

  const rows = db.prepare(`
    SELECT * FROM farmers 
    ${whereClause}
    ORDER BY id DESC 
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as unknown as Farmer[];

  // Attach calculated balance and supply metrics for each farmer
  const enriched = rows.map((farmer) => {
    const metrics = getFarmerFinancialSummary(farmer.farmer_id);
    return {
      ...farmer,
      outstanding_balance: metrics.outstandingBalance,
      total_accepted_litres: metrics.totalAcceptedLitres,
      total_collections: metrics.totalCollections,
    };
  });

  return {
    farmers: enriched,
    total,
    page,
    limit,
  };
}

export function getFarmerById(farmerId: string): Farmer | null {
  const db = getDatabase();
  const farmer = db.prepare('SELECT * FROM farmers WHERE farmer_id = ?').get(farmerId) as unknown as Farmer | undefined;
  return farmer || null;
}

export function createFarmer(data: {
  fullName: string;
  mobileNumber: string;
  address: string;
  village: string;
  taluka: string;
  district: string;
  state: string;
  pinCode: string;
  registrationDate?: string;
  emergencyContact?: string | null;
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): Farmer {
  // Input validations
  if (!data.fullName || data.fullName.trim().length < 2) {
    throw new Error('Full name is required (minimum 2 characters).');
  }
  const cleanPhone = data.mobileNumber.replace(/\D/g, '');
  if (cleanPhone.length < 10) {
    throw new Error('Valid 10-digit mobile number is required.');
  }
  if (!data.village || !data.district || !data.state) {
    throw new Error('Village, District, and State are required.');
  }

  const db = getDatabase();
  const farmerId = generateNextFarmerId();
  const now = new Date().toISOString();
  const regDate = data.registrationDate || now.split('T')[0];

  const insert = db.prepare(`
    INSERT INTO farmers (
      farmer_id, full_name, mobile_number, address, village, taluka, district, state, pin_code,
      registration_date, is_active, emergency_contact, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `);

  insert.run(
    farmerId,
    data.fullName.trim(),
    cleanPhone,
    data.address.trim(),
    data.village.trim(),
    data.taluka.trim(),
    data.district.trim(),
    data.state.trim(),
    data.pinCode.trim(),
    regDate,
    data.emergencyContact?.trim() || null,
    data.notes?.trim() || null,
    now,
    now
  );

  const created = getFarmerById(farmerId)!;

  recordAuditLog({
    action: 'FARMER_CREATED',
    actorUsername: data.actorUsername,
    actorRole: data.actorRole,
    targetType: 'farmers',
    targetId: farmerId,
    details: {
      fullName: data.fullName,
      village: data.village,
      mobileNumber: cleanPhone
    }
  });

  return created;
}

export function updateFarmer(farmerId: string, updates: Partial<Farmer>, actorUsername: string, actorRole: string): Farmer {
  const db = getDatabase();
  const existing = getFarmerById(farmerId);
  if (!existing) {
    throw new Error(`Farmer ${farmerId} not found.`);
  }

  const allowedFields = ['full_name', 'mobile_number', 'address', 'village', 'taluka', 'district', 'state', 'pin_code', 'emergency_contact', 'notes', 'is_active'];
  const updateClauses: string[] = [];
  const params: any[] = [];

  for (const [key, val] of Object.entries(updates)) {
    if (allowedFields.includes(key)) {
      updateClauses.push(`${key} = ?`);
      params.push(val);
    }
  }

  if (updateClauses.length === 0) return existing;

  const now = new Date().toISOString();
  updateClauses.push('updated_at = ?');
  params.push(now);
  params.push(farmerId);

  db.prepare(`UPDATE farmers SET ${updateClauses.join(', ')} WHERE farmer_id = ?`).run(...params);

  recordAuditLog({
    action: 'FARMER_UPDATED',
    actorUsername,
    actorRole,
    targetType: 'farmers',
    targetId: farmerId,
    details: updates
  });

  return getFarmerById(farmerId)!;
}

export function getFarmerFinancialSummary(farmerId: string): {
  totalAcceptedLitres: number;
  totalRejectedLitres: number;
  totalCollections: number;
  totalEarnings: number;
  completedPayments: number;
  pendingPayments: number;
  outstandingBalance: number;
} {
  const db = getDatabase();

  // Aggregate accepted gross payables
  const earningsRow = db.prepare(`
    SELECT 
      COALESCE(SUM(accepted_quantity), 0) as total_accepted,
      COALESCE(SUM(rejected_quantity), 0) as total_rejected,
      COUNT(*) as count_collections,
      COALESCE(SUM(gross_payable), 0) as total_earnings
    FROM collections 
    WHERE farmer_id = ? AND quality_status IN ('accepted', 'partially_accepted')
  `).get(farmerId) as { total_accepted: number; total_rejected: number; count_collections: number; total_earnings: number };

  // Aggregate completed payments
  const paidRow = db.prepare(`
    SELECT 
      COALESCE(SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END), 0) as completed_amount,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) as pending_amount
    FROM farmer_payments 
    WHERE farmer_id = ?
  `).get(farmerId) as { completed_amount: number; pending_amount: number };

  const totalEarnings = Math.round(earningsRow.total_earnings * 100) / 100;
  const completedPayments = Math.round(paidRow.completed_amount * 100) / 100;
  const outstandingBalance = Math.round((totalEarnings - completedPayments) * 100) / 100;

  return {
    totalAcceptedLitres: Math.round(earningsRow.total_accepted * 100) / 100,
    totalRejectedLitres: Math.round(earningsRow.total_rejected * 100) / 100,
    totalCollections: earningsRow.count_collections,
    totalEarnings,
    completedPayments,
    pendingPayments: Math.round(paidRow.pending_amount * 100) / 100,
    outstandingBalance,
  };
}
