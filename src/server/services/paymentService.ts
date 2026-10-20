import { getDatabase } from '../db.js';
import type { FarmerPayment } from '../types.js';
import { getFarmerFinancialSummary } from './farmerService.js';
import { recordAuditLog } from './auditService.js';

export function generateNextPaymentId(): string {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `PAY-${dateStr}-`;
  const row = db.prepare(`SELECT payment_id FROM farmer_payments WHERE payment_id LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { payment_id: string } | undefined;
  if (!row || !row.payment_id) {
    return `${prefix}0001`;
  }
  const parts = row.payment_id.split('-');
  const seq = parseInt(parts[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function listFarmerPayments(filters: {
  farmerId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
} = {}): (FarmerPayment & { farmer_name: string })[] {
  const db = getDatabase();
  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.farmerId) {
    conditions.push('p.farmer_id = ?');
    params.push(filters.farmerId);
  }
  if (filters.status) {
    conditions.push('p.status = ?');
    params.push(filters.status);
  }
  if (filters.startDate) {
    conditions.push('p.payment_date >= ?');
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    conditions.push('p.payment_date <= ?');
    params.push(filters.endDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = filters.limit || 50;

  return db.prepare(`
    SELECT p.*, f.full_name as farmer_name
    FROM farmer_payments p
    JOIN farmers f ON p.farmer_id = f.farmer_id
    ${whereClause}
    ORDER BY p.payment_date DESC, p.id DESC
    LIMIT ?
  `).all(...params, limit) as unknown as (FarmerPayment & { farmer_name: string })[];
}

export function createFarmerPayment(params: {
  farmerId: string;
  amount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'UPI';
  paymentDate?: string;
  transactionReference?: string | null;
  status?: 'completed' | 'pending';
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): FarmerPayment & { farmer_name: string } {
  if (typeof params.amount !== 'number' || params.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const db = getDatabase();
  const farmer = db.prepare('SELECT * FROM farmers WHERE farmer_id = ?').get(params.farmerId) as { farmer_id: string; full_name: string } | undefined;
  if (!farmer) {
    throw new Error(`Farmer '${params.farmerId}' not found.`);
  }

  // Calculate current outstanding balance
  const summary = getFarmerFinancialSummary(params.farmerId);

  // Allow payment up to outstanding balance plus small tolerance for rounding or recorded advances
  if (params.amount > summary.outstandingBalance && summary.outstandingBalance > 0) {
    // Flag advance notice if amount exceeds balance
    console.warn(`Payment ₹${params.amount} exceeds outstanding balance ₹${summary.outstandingBalance}. Advance payment recorded.`);
  }

  const paymentId = generateNextPaymentId();
  const now = new Date().toISOString();
  const pDate = params.paymentDate || now.split('T')[0];
  const pStatus = params.status || 'completed';

  db.prepare(`
    INSERT INTO farmer_payments (
      payment_id, farmer_id, payment_date, amount, payment_method,
      transaction_reference, status, recorded_by, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    paymentId,
    params.farmerId,
    pDate,
    params.amount,
    params.paymentMethod,
    params.transactionReference || null,
    pStatus,
    params.actorUsername,
    params.notes || null,
    now
  );

  recordAuditLog({
    action: 'FARMER_PAYMENT_RECORDED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'farmer_payments',
    targetId: paymentId,
    details: {
      farmerId: params.farmerId,
      amount: params.amount,
      method: params.paymentMethod,
      status: pStatus,
      reference: params.transactionReference
    }
  });

  return {
    id: 0,
    payment_id: paymentId,
    farmer_id: params.farmerId,
    payment_date: pDate,
    amount: params.amount,
    payment_method: params.paymentMethod,
    transaction_reference: params.transactionReference || null,
    status: pStatus,
    recorded_by: params.actorUsername,
    notes: params.notes || null,
    created_at: now,
    farmer_name: farmer.full_name,
  };
}

export function getFarmerStatement(farmerId: string, startDate?: string, endDate?: string) {
  const db = getDatabase();
  const farmer = db.prepare('SELECT * FROM farmers WHERE farmer_id = ?').get(farmerId) as { farmer_id: string; full_name: string; village: string } | undefined;
  if (!farmer) {
    throw new Error(`Farmer '${farmerId}' not found.`);
  }

  const colConditions = ['farmer_id = ?'];
  const colParams: any[] = [farmerId];
  if (startDate) {
    colConditions.push('collection_date >= ?');
    colParams.push(startDate);
  }
  if (endDate) {
    colConditions.push('collection_date <= ?');
    colParams.push(endDate);
  }

  const collections = db.prepare(`
    SELECT * FROM collections
    WHERE ${colConditions.join(' AND ')}
    ORDER BY collection_date ASC, id ASC
  `).all(...colParams);

  const payConditions = ['farmer_id = ?', "status = 'completed'"];
  const payParams: any[] = [farmerId];
  if (startDate) {
    payConditions.push('payment_date >= ?');
    payParams.push(startDate);
  }
  if (endDate) {
    payConditions.push('payment_date <= ?');
    payParams.push(endDate);
  }

  const payments = db.prepare(`
    SELECT * FROM farmer_payments
    WHERE ${payConditions.join(' AND ')}
    ORDER BY payment_date ASC, id ASC
  `).all(...payParams);

  const summary = getFarmerFinancialSummary(farmerId);

  return {
    farmer,
    startDate: startDate || 'All Time',
    endDate: endDate || 'Present',
    generatedAt: new Date().toISOString(),
    collections,
    payments,
    summary,
  };
}
