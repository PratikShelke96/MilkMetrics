import crypto from 'node:crypto';
import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { MilkCollection, QualityTest, ShiftType, MilkType, CollectionStatus } from '../types.js';
import { getApplicableRate } from './rateService.js';
import { recordAuditLog } from './auditService.js';
import { predictMilkQuality } from './mlService.js';

export async function generateNextCollectionId(): Promise<string> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `COL-${dateStr}-`;

  const { data: row, error } = await supabase
    .from('collections')
    .select('collection_id')
    .like('collection_id', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating next collection ID');

  if (!row || !row.collection_id) {
    return `${prefix}0001`;
  }
  const parts = row.collection_id.split('-');
  const seq = parseInt(parts[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

function mapCollectionRow(row: any): MilkCollection & { farmer_name: string; quality_test?: QualityTest | null } {
  const { farmers, quality_tests, ...col } = row;
  const farmerName = Array.isArray(farmers) ? farmers[0]?.full_name : farmers?.full_name;
  const qTest = Array.isArray(quality_tests) ? quality_tests[0] ?? null : quality_tests ?? null;
  return {
    ...(col as MilkCollection),
    farmer_name: farmerName || '',
    quality_test: qTest,
  };
}

export async function listCollections(filters: {
  farmerId?: string;
  status?: string;
  shift?: string;
  milkType?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
} = {}): Promise<{
  collections: (MilkCollection & { farmer_name: string; quality_test?: QualityTest | null })[];
  total: number;
  page: number;
  limit: number;
}> {
  const supabase = getSupabaseClient();
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(100, filters.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase
    .from('collections')
    .select('*, farmers!inner(full_name), quality_tests(*)', { count: 'exact' });

  if (filters.farmerId) {
    query = query.eq('farmer_id', filters.farmerId);
  }
  if (filters.status) {
    query = query.eq('quality_status', filters.status);
  }
  if (filters.shift) {
    query = query.eq('shift', filters.shift);
  }
  if (filters.milkType) {
    query = query.eq('milk_type', filters.milkType);
  }
  if (filters.startDate) {
    query = query.gte('collection_date', filters.startDate);
  }
  if (filters.endDate) {
    query = query.lte('collection_date', filters.endDate);
  }

  const { data: rows, count, error } = await query
    .order('collection_date', { ascending: false })
    .order('collection_time', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);

  throwIfSupabaseError(error, 'Failed listing collections');

  const collections = (rows ?? []).map(mapCollectionRow);
  return {
    collections,
    total: count ?? collections.length,
    page,
    limit,
  };
}

export async function getCollectionById(
  collectionId: string
): Promise<(MilkCollection & { farmer_name: string; quality_test?: QualityTest | null }) | null> {
  const supabase = getSupabaseClient();
  const { data: row, error } = await supabase
    .from('collections')
    .select('*, farmers!inner(full_name), quality_tests(*)')
    .eq('collection_id', collectionId)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed fetching collection');
  if (!row) return null;
  return mapCollectionRow(row);
}

export async function createCollection(params: {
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
}): Promise<MilkCollection & { farmer_name: string; quality_test?: QualityTest | null }> {
  const supabase = getSupabaseClient();

  const { data: farmer, error: farmerErr } = await supabase
    .from('farmers')
    .select('farmer_id, full_name, is_active')
    .eq('farmer_id', params.farmerId)
    .maybeSingle();

  throwIfSupabaseError(farmerErr, 'Failed validating farmer');

  if (!farmer) {
    throw new Error(`Farmer '${params.farmerId}' not found.`);
  }
  if (farmer.is_active !== 1) {
    throw new Error(`Farmer '${farmer.full_name}' is currently inactive. Inactive farmers cannot submit milk collections.`);
  }

  if (typeof params.measuredQuantity !== 'number' || isNaN(params.measuredQuantity) || params.measuredQuantity <= 0) {
    throw new Error('Quantity must be a positive number greater than 0.');
  }
  if (params.measuredQuantity > 2000) {
    throw new Error('Quantity exceeds single intake limit (2000 L). Please verify.');
  }

  const now = new Date();
  const colDate = params.collectionDate || now.toISOString().split('T')[0];
  const colTime = params.collectionTime || now.toTimeString().split(' ')[0];

  const rate = await getApplicableRate(params.milkType, colDate);
  const collectionId = await generateNextCollectionId();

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

  const { error: insertErr } = await supabase.from('collections').insert({
    collection_id: collectionId,
    farmer_id: params.farmerId,
    collection_date: colDate,
    collection_time: colTime,
    shift: params.shift,
    milk_type: params.milkType,
    measured_quantity: params.measuredQuantity,
    accepted_quantity: acceptedQty,
    rejected_quantity: rejectedQty,
    applied_rate: rate,
    gross_payable: grossPayable,
    quality_status: qualityStatus,
    operator_username: params.operatorUsername,
    notes: params.notes || null,
    created_at: createdAt,
    updated_at: createdAt,
  });

  throwIfSupabaseError(insertErr, 'Failed inserting collection');

  if (params.autoQuality) {
    await saveQualityTest({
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
  } else if (qualityStatus === 'accepted' && acceptedQty > 0) {
    await createBatchFromAcceptedCollection(collectionId, params.milkType, acceptedQty, params.operatorUsername);
  }

  await recordAuditLog({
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
    },
  });

  return (await getCollectionById(collectionId))!;
}

export async function saveQualityTest(params: {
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
}): Promise<QualityTest> {
  const supabase = getSupabaseClient();

  const { data: collection, error: colErr } = await supabase
    .from('collections')
    .select('*')
    .eq('collection_id', params.collectionId)
    .maybeSingle();

  throwIfSupabaseError(colErr, 'Failed fetching collection for quality test');
  if (!collection) {
    throw new Error(`Collection '${params.collectionId}' not found.`);
  }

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

  const { data: savedTest, error: upsertErr } = await supabase
    .from('quality_tests')
    .upsert(
      {
        collection_id: params.collectionId,
        ph: params.ph ?? null,
        temperature: params.temperature ?? null,
        fat_percentage: params.fatPercentage ?? null,
        snf: params.snf ?? null,
        taste_result: params.tasteResult ?? null,
        odour_result: params.odourResult ?? null,
        turbidity: params.turbidity ?? null,
        colour: params.colour ?? null,
        prediction_output: mlResult.prediction,
        prediction_confidence: mlResult.confidence,
        decision: params.decision,
        rejection_reason: params.rejectionReason ?? null,
        tester_username: params.testerUsername,
        tested_at: now,
        created_at: now,
      },
      { onConflict: 'collection_id' }
    )
    .select('*')
    .single();

  throwIfSupabaseError(upsertErr, 'Failed saving quality test');

  let acceptedQty = 0;
  let rejectedQty = 0;
  let grossPayable = 0;

  if (params.decision === 'accepted') {
    acceptedQty = Number(collection.measured_quantity);
    rejectedQty = 0;
    grossPayable = Math.round(acceptedQty * Number(collection.applied_rate) * 100) / 100;
  } else if (params.decision === 'rejected') {
    acceptedQty = 0;
    rejectedQty = Number(collection.measured_quantity);
    grossPayable = 0;
  }

  const { error: updateColErr } = await supabase
    .from('collections')
    .update({
      accepted_quantity: acceptedQty,
      rejected_quantity: rejectedQty,
      gross_payable: grossPayable,
      quality_status: params.decision,
      updated_at: now,
    })
    .eq('collection_id', params.collectionId);

  throwIfSupabaseError(updateColErr, 'Failed updating collection quality decision');

  if (params.decision === 'accepted' && acceptedQty > 0) {
    const { data: existingBatch, error: batchCheckErr } = await supabase
      .from('inventory_batches')
      .select('id')
      .eq('source_collection_id', params.collectionId)
      .limit(1)
      .maybeSingle();

    throwIfSupabaseError(batchCheckErr, 'Failed checking existing batch');

    if (!existingBatch) {
      await createBatchFromAcceptedCollection(
        params.collectionId,
        collection.milk_type,
        acceptedQty,
        params.testerUsername
      );
    }
  }

  await recordAuditLog({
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
      rejectionReason: params.rejectionReason,
    },
  });

  return savedTest as QualityTest;
}

async function createBatchFromAcceptedCollection(
  collectionId: string,
  milkType: MilkType,
  quantity: number,
  username: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `BAT-${dateStr}-`;

  const { count, error: countErr } = await supabase
    .from('inventory_batches')
    .select('*', { count: 'exact', head: true })
    .like('batch_id', `${prefix}%`);

  throwIfSupabaseError(countErr, 'Failed generating batch ID');

  const batchId = `${prefix}${String((count ?? 0) + 1).padStart(4, '0')}`;
  const now = new Date().toISOString();

  const { error: batchErr } = await supabase.from('inventory_batches').insert({
    batch_id: batchId,
    milk_type: milkType,
    initial_quantity: quantity,
    available_quantity: quantity,
    status: 'active',
    storage_location: 'Cold Storage Silo #1',
    source_collection_id: collectionId,
    created_at: now,
    updated_at: now,
  });

  throwIfSupabaseError(batchErr, 'Failed creating inventory batch');

  const movId = `MOV-${dateStr}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const { error: movErr } = await supabase.from('inventory_movements').insert({
    movement_id: movId,
    batch_id: batchId,
    movement_type: 'inward_collection',
    quantity,
    reference_id: collectionId,
    reason: 'Accepted milk procurement collection',
    recorded_by: username,
    created_at: now,
  });

  throwIfSupabaseError(movErr, 'Failed recording inward inventory movement');
}
