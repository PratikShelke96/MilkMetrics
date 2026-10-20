import { getDatabase } from '../db.js';
import type { ProcurementRate, MilkType } from '../types.js';
import { recordAuditLog } from './auditService.js';

export function getApplicableRate(milkType: string, dateStr?: string): number {
  const db = getDatabase();
  const targetDate = dateStr || new Date().toISOString();

  // Find the active rate effective on or before targetDate
  const row = db.prepare(`
    SELECT rate_per_litre 
    FROM procurement_rates 
    WHERE milk_type = ? 
      AND is_active = 1 
      AND effective_from <= ? 
      AND (effective_to IS NULL OR effective_to >= ?)
    ORDER BY effective_from DESC 
    LIMIT 1
  `).get(milkType, targetDate, targetDate) as { rate_per_litre: number } | undefined;

  if (row && typeof row.rate_per_litre === 'number') {
    return row.rate_per_litre;
  }

  // Fallback to system default rate setting or 80.0
  const setting = db.prepare("SELECT value FROM system_settings WHERE key = 'default_rate'").get() as { value: string } | undefined;
  if (setting && setting.value) {
    const parsed = parseFloat(setting.value);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  return 80.0;
}

export function getAllRates(): ProcurementRate[] {
  const db = getDatabase();
  return db.prepare('SELECT * FROM procurement_rates ORDER BY effective_from DESC, id DESC').all() as unknown as ProcurementRate[];
}

export function setProcurementRate(params: {
  milkType: MilkType;
  ratePerLitre: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  changedBy: string;
  actorRole: string;
  reason: string;
}): ProcurementRate {
  if (params.ratePerLitre <= 0) {
    throw new Error('Rate per litre must be a positive number greater than 0.');
  }

  const db = getDatabase();
  const now = new Date().toISOString();

  // Deactivate or adjust previous active rate for this milkType if needed
  db.prepare(`
    UPDATE procurement_rates 
    SET effective_to = ?, is_active = 0 
    WHERE milk_type = ? AND is_active = 1 AND effective_to IS NULL AND effective_from < ?
  `).run(params.effectiveFrom, params.milkType, params.effectiveFrom);

  const insert = db.prepare(`
    INSERT INTO procurement_rates (milk_type, rate_per_litre, effective_from, effective_to, is_active, changed_by, reason, created_at)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?)
  `);

  const result = insert.run(
    params.milkType,
    params.ratePerLitre,
    params.effectiveFrom,
    params.effectiveTo || null,
    params.changedBy,
    params.reason,
    now
  );

  const newId = Number(result.lastInsertRowid);
  const created = db.prepare('SELECT * FROM procurement_rates WHERE id = ?').get(newId) as unknown as ProcurementRate;

  recordAuditLog({
    action: 'RATE_UPDATED',
    actorUsername: params.changedBy,
    actorRole: params.actorRole,
    targetType: 'procurement_rates',
    targetId: String(newId),
    details: {
      milkType: params.milkType,
      newRate: params.ratePerLitre,
      effectiveFrom: params.effectiveFrom,
      reason: params.reason
    }
  });

  return created;
}
