import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { ProcurementRate, MilkType } from '../types.js';
import { recordAuditLog } from './auditService.js';

export async function getApplicableRate(milkType: string, dateStr?: string): Promise<number> {
  const supabase = getSupabaseClient();
  const rawDate = dateStr || new Date().toISOString();
  // Normalize YYYY-MM-DD dates to end-of-day UTC so same-day ISO rates match cleanly
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? `${rawDate}T23:59:59.999Z` : rawDate;

  const { data: row, error } = await supabase
    .from('procurement_rates')
    .select('rate_per_litre')
    .eq('milk_type', milkType)
    .eq('is_active', 1)
    .lte('effective_from', targetDate)
    .or(`effective_to.is.null,effective_to.gte.${targetDate}`)
    .order('effective_from', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed querying procurement_rates');

  if (row && typeof row.rate_per_litre === 'number') {
    return row.rate_per_litre;
  }

  const { data: setting, error: settingErr } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', 'default_rate')
    .maybeSingle();

  throwIfSupabaseError(settingErr, 'Failed reading default_rate setting');

  if (setting && setting.value) {
    const parsed = parseFloat(setting.value);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  return 80.0;
}

export async function getAllRates(): Promise<ProcurementRate[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('procurement_rates')
    .select('*')
    .order('effective_from', { ascending: false })
    .order('id', { ascending: false });

  throwIfSupabaseError(error, 'Failed listing procurement_rates');
  return (data ?? []) as ProcurementRate[];
}

export async function setProcurementRate(params: {
  milkType: MilkType;
  ratePerLitre: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  changedBy: string;
  actorRole: string;
  reason: string;
}): Promise<ProcurementRate> {
  if (params.ratePerLitre <= 0) {
    throw new Error('Rate per litre must be a positive number greater than 0.');
  }

  const supabase = getSupabaseClient();
  const now = new Date().toISOString();

  // Deactivate previous open-ended active rate for this milkType before effectiveFrom
  const { error: updateErr } = await supabase
    .from('procurement_rates')
    .update({ effective_to: params.effectiveFrom, is_active: 0 })
    .eq('milk_type', params.milkType)
    .eq('is_active', 1)
    .is('effective_to', null)
    .lt('effective_from', params.effectiveFrom);

  throwIfSupabaseError(updateErr, 'Failed deactivating prior procurement rate');

  const { data: created, error: insertErr } = await supabase
    .from('procurement_rates')
    .insert({
      milk_type: params.milkType,
      rate_per_litre: params.ratePerLitre,
      effective_from: params.effectiveFrom,
      effective_to: params.effectiveTo || null,
      is_active: 1,
      changed_by: params.changedBy,
      reason: params.reason,
      created_at: now,
    })
    .select('*')
    .single();

  throwIfSupabaseError(insertErr, 'Failed creating procurement rate');

  await recordAuditLog({
    action: 'RATE_UPDATED',
    actorUsername: params.changedBy,
    actorRole: params.actorRole,
    targetType: 'procurement_rates',
    targetId: String(created.id),
    details: {
      milkType: params.milkType,
      newRate: params.ratePerLitre,
      effectiveFrom: params.effectiveFrom,
      reason: params.reason,
    },
  });

  return created as ProcurementRate;
}
