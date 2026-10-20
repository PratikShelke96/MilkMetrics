import { getDatabase } from '../db.js';
import type { MilkCollection, QualityTest, ShiftType, MilkType, CollectionStatus } from '../types.js';
import { getApplicableRate } from './rateService.js';
import { recordAuditLog } from './auditService.js';
import { predictMilkQuality } from './mlService.js';

export function generateNextCollectionId(): string {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `COL-${dateStr}-`;
  const row = db.prepare(`SELECT collection_id FROM collections WHERE collection_id LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { collection_id: string } | undefined;
  if (!row || !row.collection_id) {
    return `${prefix}0001`;
  }
  const parts = row.collection_id.split('-');
  const seq = parseInt(parts[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function listCollections(filters: {
  farmerId?: string;
  status?: string;
  shift?: string;
  milkType?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
} = {}): { collections: (MilkCollection & { farmer_name: string; quality_test?: QualityTest | null })[]; total: number; page: number; limit: number } {
  const db = getDatabase();
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(100, filters.limit || 20));
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.farmerId) {
    conditions.push('c.farmer_id = ?');
    params.push(filters.farmerId);
  }

  if (filters.status) {
    conditions.push('c.quality_status = ?');
    params.push(filters.status);
  }

  if (filters.shift) {
    conditions.push('c.shift = ?');
    params.push(filters.shift);
  }

  if (filters.milkType) {
    conditions.push('c.milk_type = ?');
    params.push(filters.milkType);
  }

  if (filters.startDate) {
    conditions.push('c.collection_date >= ?');
    params.push(filters.startDate);
  }

  if (filters.endDate) {
    conditions.push('c.collection_date <= ?');
    params.push(filters.endDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRow = db.prepare(`SELECT COUNT(*) as count FROM collections c ${whereClause}`).get(...params) as { count: number };
  const total = countRow.count;

  const rows = db.prepare(`
    SELECT c.*, f.full_name as farmer_name
    FROM collections c
    JOIN farmers f ON c.farmer_id = f.farmer_id
    ${whereClause}
    ORDER BY c.collection_date DESC, c.collection_time DESC, c.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as unknown as (MilkCollection & { farmer_name: string })[];

  const enriched = rows.map((col) => {
    const qTest = db.prepare('SELECT * FROM quality_tests WHERE collection_id = ?').get(col.collection_id) as unknown as QualityTest | undefined;
    return {
      ...col,
      quality_test: qTest || null,
    };
  });

  return {
    collections: enriched,
    total,
    page,
    limit,
  };
}

export function getCollectionById(collectionId: string): (MilkCollection & { farmer_name: string; quality_test?: QualityTest | null }) | null {
  const db = getDatabase();
  const col = db.prepare(`
    SELECT c.*, f.full_name as farmer_name
    FROM collections c
    JOIN farmers f ON c.farmer_id = f.farmer_id
    WHERE c.collection_id = ?
  `).get(collectionId) as unknown as (MilkCollection & { farmer_name: string }) | undefined;

  if (!col) return null;

  const qTest = db.prepare('SELECT * FROM quality_tests WHERE collection_id = ?').get(collectionId) as unknown as QualityTest | undefined;
  return {
    ...col,
    quality_test: qTest || null,
  };
}

export function createCollection(params: {
  farmerId: string;
  collectionDate?: string;
  collectionTime?: string;
  shift: ShiftType;
  milkType: MilkType;
  measuredQuantity: number;
  operatorUsername: string;
  operatorRole: string;
  notes?: string | null;
  autoQuality?: {
    ph?: number;
    temperature?: number;
    fatPercentage?: number;
    snf?: number;
    tasteResult?: string;
    odourResult?: string;
    turbidity?: string;
    colour?: string;
    decision?: CollectionStatus;
  };
}): MilkCollection & { farmer_name: string; quality_test?: QualityTest | null } {
  const db = getDatabase();

  // 1. Validate farmer
  const farmer = db.prepare('SELECT * FROM farmers WHERE farmer_id = ?').get(params.farmerId) as { farmer_id: string; full_name: string; is_active: number } | undefined;
  if (!farmer) {
    throw new Error(`Farmer '${params.farmerId}' not found.`);
  }
  if (farmer.is_active !== 1) {
    throw new Error(`Farmer '${farmer.full_name}' is currently inactive. Inactive farmers cannot submit milk collections.`);
  }

  // 2. Validate quantity
  if (typeof params.measuredQuantity !== 'number' || params.measuredQuantity <= 0) {
    throw new Error('Quantity must be a positive number greater than 0.');
  }
  if (params.measuredQuantity > 2000) {
    throw new Error('Quantity exceeds single intake limit (2000 L). Please verify.');
  }

  const now = new Date();
  const colDate = params.collectionDate || now.toISOString().split('T')[0];
  const colTime = params.collectionTime || now.toTimeString().split(' ')[0];

  // 3. Snapshot applicable rate
  const rate = getApplicableRate(params.milkType, colDate);
  const collectionId = generateNextCollectionId();

  // Initial calculation
  let qualityStatus: CollectionStatus = 'pending';
  let acceptedQty = 0;
  let rejectedQty = 0;
  let grossPayable = 0;

  if (params.autoQuality && params.autoQuality.decision) {
    qualityStatus = params.autoQuality.decision;
    if (qualityStatus === 'accepted') {
      acceptedQty = params.measuredQuantity;
      rejectedQty = 0;
      grossPayable = Math.round(acceptedQty * rate * 100) / 100;
    } else if (qualityStatus === 'rejected') {
      acceptedQty = 0;
      rejectedQty = params.measuredQuantity;
      grossPayable = 0;
    }
  }

  const createdAt = now.toISOString();

  // Insert collection
  db.prepare(`
    INSERT INTO collections (
      collection_id, farmer_id, collection_date, collection_time, shift, milk_type,
      measured_quantity, accepted_quantity, rejected_quantity, applied_rate,
      gross_payable, quality_status, operator_username, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    collectionId,
    params.farmerId,
    colDate,
    colTime,
    params.shift,
    params.milkType,
    params.measuredQuantity,
    acceptedQty,
    rejectedQty,
    rate,
    grossPayable,
    qualityStatus,
    params.operatorUsername,
    params.notes || null,
    createdAt,
    createdAt
  );

  // If quality test provided, save it
  if (params.autoQuality) {
    saveQualityTest({
      collectionId,
      ph: params.autoQuality.ph,
      temperature: params.autoQuality.temperature,
      fatPercentage: params.autoQuality.fatPercentage,
      snf: params.autoQuality.snf,
      tasteResult: params.autoQuality.tasteResult,
      odourResult: params.autoQuality.odourResult,
      turbidity: params.autoQuality.turbidity,
      colour: params.autoQuality.colour,
      decision: qualityStatus,
      testerUsername: params.operatorUsername,
      actorRole: params.operatorRole,
    });
  }

  // If accepted, add to inventory batch atomically
  if (qualityStatus === 'accepted' && acceptedQty > 0) {
    createBatchFromAcceptedCollection(collectionId, params.milkType, acceptedQty, params.operatorUsername);
  }

  recordAuditLog({
    action: 'COLLECTION_RECORDED',
    actorUsername: params.operatorUsername,
    actorRole: params.operatorRole,
    targetType: 'collections',
    targetId: collectionId,
    details: {
      farmerId: params.farmerId,
      quantity: params.measuredQuantity,
      milkType: params.milkType,
      shift: params.shift,
      rate,
      qualityStatus,
      grossPayable,
    }
  });

  return getCollectionById(collectionId)!;
}

export function saveQualityTest(params: {
  collectionId: string;
  ph?: number | null;
  temperature?: number | null;
  fatPercentage?: number | null;
  snf?: number | null;
  tasteResult?: string | null;
  odourResult?: string | null;
  turbidity?: string | null;
  colour?: string | null;
  decision: CollectionStatus;
  rejectionReason?: string | null;
  testerUsername: string;
  actorRole: string;
}): QualityTest {
  const db = getDatabase();
  const collection = db.prepare('SELECT * FROM collections WHERE collection_id = ?').get(params.collectionId) as unknown as MilkCollection | undefined;
  if (!collection) {
    throw new Error(`Collection '${params.collectionId}' not found.`);
  }

  // Run ML advisory check
  const mlResult = predictMilkQuality({
    milkType: collection.milk_type,
    ph: params.ph,
    temperature: params.temperature,
    fatPercentage: params.fatPercentage,
    snf: params.snf,
    tasteResult: params.tasteResult,
    odourResult: params.odourResult,
    turbidity: params.turbidity,
    colour: params.colour,
  });

  const now = new Date().toISOString();

  // Upsert into quality_tests
  const existingTest = db.prepare('SELECT id FROM quality_tests WHERE collection_id = ?').get(params.collectionId) as { id: number } | undefined;

  if (existingTest) {
    db.prepare(`
      UPDATE quality_tests SET
        ph = ?, temperature = ?, fat_percentage = ?, snf = ?,
        taste_result = ?, odour_result = ?, turbidity = ?, colour = ?,
        prediction_output = ?, prediction_confidence = ?,
        decision = ?, rejection_reason = ?, tester_username = ?, tested_at = ?
      WHERE collection_id = ?
    `).run(
      params.ph ?? null,
      params.temperature ?? null,
      params.fatPercentage ?? null,
      params.snf ?? null,
      params.tasteResult ?? null,
      params.odourResult ?? null,
      params.turbidity ?? null,
      params.colour ?? null,
      mlResult.prediction,
      mlResult.confidence,
      params.decision,
      params.rejectionReason ?? null,
      params.testerUsername,
      now,
      params.collectionId
    );
  } else {
    db.prepare(`
      INSERT INTO quality_tests (
        collection_id, ph, temperature, fat_percentage, snf, taste_result, odour_result,
        turbidity, colour, prediction_output, prediction_confidence, decision, rejection_reason,
        tester_username, tested_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.collectionId,
      params.ph ?? null,
      params.temperature ?? null,
      params.fatPercentage ?? null,
      params.snf ?? null,
      params.tasteResult ?? null,
      params.odourResult ?? null,
      params.turbidity ?? null,
      params.colour ?? null,
      mlResult.prediction,
      mlResult.confidence,
      params.decision,
      params.rejectionReason ?? null,
      params.testerUsername,
      now,
      now
    );
  }

  // Update collection status & recalculate payable
  let acceptedQty = 0;
  let rejectedQty = 0;
  let grossPayable = 0;

  if (params.decision === 'accepted') {
    acceptedQty = collection.measured_quantity;
    rejectedQty = 0;
    grossPayable = Math.round(acceptedQty * collection.applied_rate * 100) / 100;
  } else if (params.decision === 'rejected') {
    acceptedQty = 0;
    rejectedQty = collection.measured_quantity;
    grossPayable = 0;
  } else if (params.decision === 'pending') {
    acceptedQty = 0;
    rejectedQty = 0;
    grossPayable = 0;
  }

  db.prepare(`
    UPDATE collections SET
      accepted_quantity = ?,
      rejected_quantity = ?,
      gross_payable = ?,
      quality_status = ?,
      updated_at = ?
    WHERE collection_id = ?
  `).run(acceptedQty, rejectedQty, grossPayable, params.decision, now, params.collectionId);

  // If newly accepted, create or ensure inventory batch exists
  if (params.decision === 'accepted' && acceptedQty > 0) {
    const existingBatch = db.prepare('SELECT id FROM inventory_batches WHERE source_collection_id = ?').get(params.collectionId);
    if (!existingBatch) {
      createBatchFromAcceptedCollection(params.collectionId, collection.milk_type, acceptedQty, params.testerUsername);
    }
  }

  recordAuditLog({
    action: 'QUALITY_DECISION_RECORDED',
    actorUsername: params.testerUsername,
    actorRole: params.actorRole,
    targetType: 'quality_tests',
    targetId: params.collectionId,
    details: {
      decision: params.decision,
      ph: params.ph,
      fat: params.fatPercentage,
      mlPrediction: mlResult.prediction,
      rejectionReason: params.rejectionReason
    }
  });

  return db.prepare('SELECT * FROM quality_tests WHERE collection_id = ?').get(params.collectionId) as unknown as QualityTest;
}

function createBatchFromAcceptedCollection(collectionId: string, milkType: MilkType, quantity: number, username: string): void {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `BAT-${dateStr}-`;
  const countRow = db.prepare(`SELECT COUNT(*) as count FROM inventory_batches WHERE batch_id LIKE ?`).get(`${prefix}%`) as { count: number };
  const batchId = `${prefix}${String(countRow.count + 1).padStart(4, '0')}`;
  const now = new Date().toISOString();

  // Create batch
  db.prepare(`
    INSERT INTO inventory_batches (
      batch_id, milk_type, initial_quantity, available_quantity, status, storage_location, source_collection_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'active', 'Cold Storage Silo #1', ?, ?, ?)
  `).run(batchId, milkType, quantity, quantity, collectionId, now, now);

  // Record movement
  const movId = `MOV-${dateStr}-${Date.now().toString().slice(-4)}`;
  db.prepare(`
    INSERT INTO inventory_movements (
      movement_id, batch_id, movement_type, quantity, reference_id, reason, recorded_by, created_at
    ) VALUES (?, ?, 'inward_collection', ?, ?, 'Accepted milk procurement collection', ?, ?)
  `).run(movId, batchId, quantity, collectionId, username, now);
}
