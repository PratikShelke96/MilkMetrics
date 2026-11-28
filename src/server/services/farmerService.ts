import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { Farmer } from '../types.js';
import { recordAuditLog } from './auditService.js';

export async function generateNextFarmerId(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data: row, error } = await supabase
    .from('farmers')
    .select('farmer_id')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating next farmer ID');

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

export async function listFarmers(filters: FarmerFilters = {}): Promise<{
  farmers: (Farmer & { outstanding_balance: number; total_accepted_litres: number; total_collections: number })[];
  total: number;
  page: number;
  limit: number;
}> {
  const supabase = getSupabaseClient();
  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, Math.min(100, filters.limit || 20));
  const offset = (page - 1) * limit;

  let query = supabase.from('farmers').select('*', { count: 'exact' });

  if (filters.search) {
    const term = filters.search.trim().replace(/[,%()]/g, '');
    if (term) {
      query = query.or(
        `full_name.ilike.%${term}%,farmer_id.ilike.%${term}%,mobile_number.ilike.%${term}%`
      );
    }
  }

  if (filters.village) {
    query = query.ilike('village', `%${filters.village.trim()}%`);
  }

  if (filters.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive ? 1 : 0);
  }

  const { data: rows, count, error } = await query
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);

  throwIfSupabaseError(error, 'Failed listing farmers');

  const farmers = (rows ?? []) as Farmer[];
  if (farmers.length === 0) {
    return { farmers: [], total: count ?? 0, page, limit };
  }

  const farmerIds = farmers.map((f) => f.farmer_id);

  const [{ data: collections, error: colErr }, { data: payments, error: payErr }] = await Promise.all([
    supabase
      .from('collections')
      .select('farmer_id, accepted_quantity, gross_payable')
      .in('farmer_id', farmerIds)
      .in('quality_status', ['accepted', 'partially_accepted']),
    supabase
      .from('farmer_payments')
      .select('farmer_id, amount')
      .in('farmer_id', farmerIds)
      .eq('status', 'completed'),
  ]);

  throwIfSupabaseError(colErr, 'Failed fetching farmer collection summaries');
  throwIfSupabaseError(payErr, 'Failed fetching farmer payment summaries');

  const colMap = new Map<string, { accepted: number; earnings: number; count: number }>();
  for (const c of collections ?? []) {
    const entry = colMap.get(c.farmer_id) || { accepted: 0, earnings: 0, count: 0 };
    entry.accepted += Number(c.accepted_quantity || 0);
    entry.earnings += Number(c.gross_payable || 0);
    entry.count += 1;
    colMap.set(c.farmer_id, entry);
  }

  const payMap = new Map<string, number>();
  for (const p of payments ?? []) {
    payMap.set(p.farmer_id, (payMap.get(p.farmer_id) || 0) + Number(p.amount || 0));
  }

  const enriched = farmers.map((farmer) => {
    const cStats = colMap.get(farmer.farmer_id) || { accepted: 0, earnings: 0, count: 0 };
    const totalEarnings = Math.round(cStats.earnings * 100) / 100;
    const completedPayments = Math.round((payMap.get(farmer.farmer_id) || 0) * 100) / 100;
    return {
      ...farmer,
      outstanding_balance: Math.round((totalEarnings - completedPayments) * 100) / 100,
      total_accepted_litres: Math.round(cStats.accepted * 100) / 100,
      total_collections: cStats.count,
    };
  });

  return {
    farmers: enriched,
    total: count ?? enriched.length,
    page,
    limit,
  };
}

export async function getFarmerById(farmerId: string): Promise<Farmer | null> {
  const supabase = getSupabaseClient();
  const { data: farmer, error } = await supabase
    .from('farmers')
    .select('*')
    .eq('farmer_id', farmerId)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed fetching farmer');
  return (farmer as Farmer) || null;
}

export async function createFarmer(data: {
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
}): Promise<Farmer> {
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

  const supabase = getSupabaseClient();
  const farmerId = await generateNextFarmerId();
  const now = new Date().toISOString();
  const regDate = data.registrationDate || now.split('T')[0];

  const { data: created, error } = await supabase
    .from('farmers')
    .insert({
      farmer_id: farmerId,
      full_name: data.fullName.trim(),
      mobile_number: cleanPhone,
      address: data.address.trim(),
      village: data.village.trim(),
      taluka: data.taluka.trim(),
      district: data.district.trim(),
      state: data.state.trim(),
      pin_code: data.pinCode.trim(),
      registration_date: regDate,
      is_active: 1,
      emergency_contact: data.emergencyContact?.trim() || null,
      notes: data.notes?.trim() || null,
      created_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  throwIfSupabaseError(error, 'Failed creating farmer');

  await recordAuditLog({
    action: 'FARMER_CREATED',
    actorUsername: data.actorUsername,
    actorRole: data.actorRole,
    targetType: 'farmers',
    targetId: farmerId,
    details: {
      fullName: data.fullName,
      village: data.village,
      mobileNumber: cleanPhone,
    },
  });

  return created as Farmer;
}

export async function updateFarmer(
  farmerId: string,
  updates: Partial<Farmer>,
  actorUsername: string,
  actorRole: string
): Promise<Farmer> {
  const existing = await getFarmerById(farmerId);
  if (!existing) {
    throw new Error(`Farmer ${farmerId} not found.`);
  }

  const allowedFields = [
    'full_name',
    'mobile_number',
    'address',
    'village',
    'taluka',
    'district',
    'state',
    'pin_code',
    'emergency_contact',
    'notes',
    'is_active',
  ];
  const patch: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(updates)) {
    if (allowedFields.includes(key)) {
      patch[key] = val;
    }
  }

  if (Object.keys(patch).length === 0) return existing;

  patch.updated_at = new Date().toISOString();

  const supabase = getSupabaseClient();
  const { data: updated, error } = await supabase
    .from('farmers')
    .update(patch)
    .eq('farmer_id', farmerId)
    .select('*')
    .single();

  throwIfSupabaseError(error, 'Failed updating farmer');

  await recordAuditLog({
    action: 'FARMER_UPDATED',
    actorUsername,
    actorRole,
    targetType: 'farmers',
    targetId: farmerId,
    details: updates,
  });

  return updated as Farmer;
}

export async function getFarmerFinancialSummary(farmerId: string): Promise<{
  totalAcceptedLitres: number;
  totalRejectedLitres: number;
  totalCollections: number;
  totalEarnings: number;
  completedPayments: number;
  pendingPayments: number;
  outstandingBalance: number;
}> {
  const supabase = getSupabaseClient();

  const [{ data: cols, error: colErr }, { data: pays, error: payErr }] = await Promise.all([
    supabase
      .from('collections')
      .select('accepted_quantity, rejected_quantity, gross_payable')
      .eq('farmer_id', farmerId)
      .in('quality_status', ['accepted', 'partially_accepted']),
    supabase
      .from('farmer_payments')
      .select('amount, status')
      .eq('farmer_id', farmerId),
  ]);

  throwIfSupabaseError(colErr, 'Failed fetching farmer earnings');
  throwIfSupabaseError(payErr, 'Failed fetching farmer payments');

  let totalAccepted = 0;
  let totalRejected = 0;
  let totalEarningsRaw = 0;
  for (const c of cols ?? []) {
    totalAccepted += Number(c.accepted_quantity || 0);
    totalRejected += Number(c.rejected_quantity || 0);
    totalEarningsRaw += Number(c.gross_payable || 0);
  }

  let completedAmount = 0;
  let pendingAmount = 0;
  for (const p of pays ?? []) {
    if (p.status === 'completed') completedAmount += Number(p.amount || 0);
    if (p.status === 'pending') pendingAmount += Number(p.amount || 0);
  }

  const totalEarnings = Math.round(totalEarningsRaw * 100) / 100;
  const completedPayments = Math.round(completedAmount * 100) / 100;
  const outstandingBalance = Math.round((totalEarnings - completedPayments) * 100) / 100;

  return {
    totalAcceptedLitres: Math.round(totalAccepted * 100) / 100,
    totalRejectedLitres: Math.round(totalRejected * 100) / 100,
    totalCollections: (cols ?? []).length,
    totalEarnings,
    completedPayments,
    pendingPayments: Math.round(pendingAmount * 100) / 100,
    outstandingBalance,
  };
}
