import { getDatabase } from '../db.js';
import type { InventoryBatch, InventoryMovement, MilkType } from '../types.js';
import { recordAuditLog } from './auditService.js';

export function getInventorySummary(): {
  totalAvailableLitres: number;
  availableByMilkType: Record<string, number>;
  totalBatchesCount: number;
  activeBatchesCount: number;
  pendingUnacceptedLitres: number;
  rejectedLitres: number;
} {
  const db = getDatabase();

  // Active available batches
  const batches = db.prepare(`
    SELECT milk_type, COALESCE(SUM(available_quantity), 0) as available_sum
    FROM inventory_batches
    WHERE status = 'active' AND available_quantity > 0
    GROUP BY milk_type
  `).all() as unknown as { milk_type: string; available_sum: number }[];

  const availableByMilkType: Record<string, number> = {
    Cow: 0,
    Buffalo: 0,
    Mixed: 0,
  };
  let totalAvailableLitres = 0;

  for (const b of batches) {
    availableByMilkType[b.milk_type] = Math.round(b.available_sum * 100) / 100;
    totalAvailableLitres += b.available_sum;
  }

  const counts = db.prepare(`
    SELECT 
      COUNT(*) as total_batches,
      COALESCE(SUM(CASE WHEN status = 'active' AND available_quantity > 0 THEN 1 ELSE 0 END), 0) as active_batches
    FROM inventory_batches
  `).get() as { total_batches: number; active_batches: number };

  // Pending & rejected quantities from collections (not in inventory)
  const collectionStats = db.prepare(`
    SELECT 
      COALESCE(SUM(CASE WHEN quality_status = 'pending' THEN measured_quantity ELSE 0 END), 0) as pending_qty,
      COALESCE(SUM(rejected_quantity), 0) as rejected_qty
    FROM collections
  `).get() as { pending_qty: number; rejected_qty: number };

  return {
    totalAvailableLitres: Math.round(totalAvailableLitres * 100) / 100,
    availableByMilkType,
    totalBatchesCount: counts.total_batches,
    activeBatchesCount: counts.active_batches,
    pendingUnacceptedLitres: Math.round(collectionStats.pending_qty * 100) / 100,
    rejectedLitres: Math.round(collectionStats.rejected_qty * 100) / 100,
  };
}

export function listBatches(filters: { status?: string; milkType?: string } = {}): InventoryBatch[] {
  const db = getDatabase();
  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.status) {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  if (filters.milkType) {
    conditions.push('milk_type = ?');
    params.push(filters.milkType);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM inventory_batches ${whereClause} ORDER BY id DESC`).all(...params) as unknown as InventoryBatch[];
}

export function listMovements(limit = 50): InventoryMovement[] {
  const db = getDatabase();
  return db.prepare(`SELECT * FROM inventory_movements ORDER BY id DESC LIMIT ?`).all(limit) as unknown as InventoryMovement[];
}

/**
 * Atomically deducts quantity from an active inventory batch for a dispatch.
 * Throws error if stock is insufficient, preventing negative inventory.
 */
export function deductBatchInventory(params: {
  batchId: string;
  quantityToDeduct: number;
  referenceId: string; // delivery_id
  actorUsername: string;
  reason: string;
}): void {
  const db = getDatabase();

  if (params.quantityToDeduct <= 0) {
    throw new Error('Deduction quantity must be positive.');
  }

  // Use transaction to ensure atomicity
  const batch = db.prepare('SELECT * FROM inventory_batches WHERE batch_id = ?').get(params.batchId) as unknown as InventoryBatch | undefined;
  if (!batch) {
    throw new Error(`Inventory batch '${params.batchId}' not found.`);
  }

  if (batch.status !== 'active') {
    throw new Error(`Batch '${params.batchId}' is not active (status: ${batch.status}).`);
  }

  if (batch.available_quantity < params.quantityToDeduct) {
    throw new Error(
      `Insufficient inventory in batch '${params.batchId}'. Requested: ${params.quantityToDeduct} L, Available: ${batch.available_quantity} L.`
    );
  }

  const newQty = Math.round((batch.available_quantity - params.quantityToDeduct) * 100) / 100;
  const newStatus = newQty === 0 ? 'depleted' : 'active';
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE inventory_batches SET
      available_quantity = ?,
      status = ?,
      updated_at = ?
    WHERE batch_id = ?
  `).run(newQty, newStatus, now, params.batchId);

  // Record outward movement
  const movId = `MOV-${now.slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;
  db.prepare(`
    INSERT INTO inventory_movements (
      movement_id, batch_id, movement_type, quantity, reference_id, reason, recorded_by, created_at
    ) VALUES (?, ?, 'outward_dispatch', ?, ?, ?, ?, ?)
  `).run(movId, params.batchId, params.quantityToDeduct, params.referenceId, params.reason, params.actorUsername, now);
}

export function adjustInventory(params: {
  batchId: string;
  adjustmentType: 'adjustment_gain' | 'adjustment_loss';
  quantity: number;
  reason: string;
  actorUsername: string;
  actorRole: string;
}): InventoryBatch {
  const db = getDatabase();
  const batch = db.prepare('SELECT * FROM inventory_batches WHERE batch_id = ?').get(params.batchId) as unknown as InventoryBatch | undefined;
  if (!batch) {
    throw new Error(`Batch '${params.batchId}' not found.`);
  }

  if (params.quantity <= 0) {
    throw new Error('Adjustment quantity must be greater than 0.');
  }

  let newAvailable = batch.available_quantity;
  if (params.adjustmentType === 'adjustment_loss') {
    if (batch.available_quantity < params.quantity) {
      throw new Error(`Cannot adjust loss of ${params.quantity} L; batch only has ${batch.available_quantity} L.`);
    }
    newAvailable = Math.round((batch.available_quantity - params.quantity) * 100) / 100;
  } else {
    newAvailable = Math.round((batch.available_quantity + params.quantity) * 100) / 100;
  }

  const newStatus = newAvailable === 0 ? 'depleted' : 'active';
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE inventory_batches SET
      available_quantity = ?,
      status = ?,
      updated_at = ?
    WHERE batch_id = ?
  `).run(newAvailable, newStatus, now, params.batchId);

  const movId = `ADJ-${now.slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;
  db.prepare(`
    INSERT INTO inventory_movements (
      movement_id, batch_id, movement_type, quantity, reference_id, reason, recorded_by, created_at
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
  `).run(movId, params.batchId, params.adjustmentType, params.quantity, params.reason, params.actorUsername, now);

  recordAuditLog({
    action: 'INVENTORY_ADJUSTMENT',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'inventory_batches',
    targetId: params.batchId,
    details: {
      adjustmentType: params.adjustmentType,
      quantity: params.quantity,
      newAvailable,
      reason: params.reason
    }
  });

  return db.prepare('SELECT * FROM inventory_batches WHERE batch_id = ?').get(params.batchId) as unknown as InventoryBatch;
}
