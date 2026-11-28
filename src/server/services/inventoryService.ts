import crypto from 'node:crypto';
import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { InventoryBatch, InventoryMovement } from '../types.js';

export async function getInventorySummary(): Promise<{
  totalAvailableLitres: number;
  availableByMilkType: Record<string, number>;
  totalBatchesCount: number;
  activeBatchesCount: number;
  pendingUnacceptedLitres: number;
  rejectedLitres: number;
}> {
  const supabase = getSupabaseClient();

  const [{ data: batches, error: batchErr }, { data: collections, error: colErr }] = await Promise.all([
    supabase.from('inventory_batches').select('milk_type, available_quantity, status'),
    supabase.from('collections').select('quality_status, measured_quantity, rejected_quantity'),
  ]);

  throwIfSupabaseError(batchErr, 'Failed fetching inventory summary');
  throwIfSupabaseError(colErr, 'Failed fetching collection stats for inventory');

  const availableByMilkType: Record<string, number> = {
    Cow: 0,
    Buffalo: 0,
    Mixed: 0,
  };
  let totalAvailableLitres = 0;
  let activeBatchesCount = 0;

  for (const b of batches ?? []) {
    const qty = Number(b.available_quantity || 0);
    if (b.status === 'active' && qty > 0) {
      activeBatchesCount += 1;
      availableByMilkType[b.milk_type] =
        Math.round(((availableByMilkType[b.milk_type] || 0) + qty) * 100) / 100;
      totalAvailableLitres += qty;
    }
  }

  let pendingQty = 0;
  let rejectedQty = 0;
  for (const c of collections ?? []) {
    if (c.quality_status === 'pending') {
      pendingQty += Number(c.measured_quantity || 0);
    }
    rejectedQty += Number(c.rejected_quantity || 0);
  }

  return {
    totalAvailableLitres: Math.round(totalAvailableLitres * 100) / 100,
    availableByMilkType,
    totalBatchesCount: (batches ?? []).length,
    activeBatchesCount,
    pendingUnacceptedLitres: Math.round(pendingQty * 100) / 100,
    rejectedLitres: Math.round(rejectedQty * 100) / 100,
  };
}

export async function listBatches(filters: { status?: string; milkType?: string } = {}): Promise<InventoryBatch[]> {
  const supabase = getSupabaseClient();
  let query = supabase.from('inventory_batches').select('*');

  if (filters.status) {
    query = query.eq('status', filters.status);
  }
  if (filters.milkType) {
    query = query.eq('milk_type', filters.milkType);
  }

  const { data, error } = await query.order('id', { ascending: false });
  throwIfSupabaseError(error, 'Failed listing inventory batches');
  return (data ?? []) as InventoryBatch[];
}

export async function listMovements(limit = 50): Promise<InventoryMovement[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('inventory_movements')
    .select('*')
    .order('id', { ascending: false })
    .limit(limit);

  throwIfSupabaseError(error, 'Failed listing inventory movements');
  return (data ?? []) as InventoryMovement[];
}

export async function adjustInventory(params: {
  batchId: string;
  adjustmentType: 'adjustment_gain' | 'adjustment_loss';
  quantity: number;
  reason: string;
  actorUsername: string;
  actorRole: string;
}): Promise<InventoryBatch> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const movId = `ADJ-${dateStr}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const { data, error } = await supabase.rpc('adjust_inventory_atomic', {
    p_batch_id: params.batchId,
    p_adjustment_type: params.adjustmentType,
    p_quantity: params.quantity,
    p_movement_id: movId,
    p_reason: params.reason,
    p_actor_username: params.actorUsername,
    p_actor_role: params.actorRole,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as InventoryBatch;
}
