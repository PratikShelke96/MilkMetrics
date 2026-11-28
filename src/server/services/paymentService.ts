import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { FarmerPayment } from '../types.js';
import { getFarmerFinancialSummary } from './farmerService.js';
import { recordAuditLog } from './auditService.js';

export async function generateNextPaymentId(): Promise<string> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `PAY-${dateStr}-`;

  const { data: row, error } = await supabase
    .from('farmer_payments')
    .select('payment_id')
    .like('payment_id', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating next payment ID');

  if (!row || !row.payment_id) {
    return `${prefix}0001`;
  }
  const parts = row.payment_id.split('-');
  const seq = parseInt(parts[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export async function listFarmerPayments(filters: {
  farmerId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
} = {}): Promise<(FarmerPayment & { farmer_name: string })[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from('farmer_payments')
    .select('*, farmers!inner(full_name)');

  if (filters.farmerId) {
    query = query.eq('farmer_id', filters.farmerId);
  }
  if (filters.status) {
    query = query.eq('status', filters.status);
  }
  if (filters.startDate) {
    query = query.gte('payment_date', filters.startDate);
  }
  if (filters.endDate) {
    query = query.lte('payment_date', filters.endDate);
  }

  const limit = filters.limit || 50;
  const { data: rows, error } = await query
    .order('payment_date', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  throwIfSupabaseError(error, 'Failed listing farmer payments');

  return (rows ?? []).map((row: any) => {
    const { farmers, ...payment } = row;
    const farmerName = Array.isArray(farmers) ? farmers[0]?.full_name : farmers?.full_name;
    return {
      ...(payment as FarmerPayment),
      farmer_name: farmerName || '',
    };
  });
}

export async function createFarmerPayment(params: {
  farmerId: string;
  amount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'UPI';
  paymentDate?: string;
  transactionReference?: string | null;
  status?: 'completed' | 'pending';
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): Promise<FarmerPayment & { farmer_name: string }> {
  if (typeof params.amount !== 'number' || isNaN(params.amount) || params.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const supabase = getSupabaseClient();
  const { data: farmer, error: farmerErr } = await supabase
    .from('farmers')
    .select('farmer_id, full_name')
    .eq('farmer_id', params.farmerId)
    .maybeSingle();

  throwIfSupabaseError(farmerErr, 'Failed checking farmer');
  if (!farmer) {
    throw new Error(`Farmer '${params.farmerId}' not found.`);
  }

  const summary = await getFarmerFinancialSummary(params.farmerId);
  if (params.amount > summary.outstandingBalance && summary.outstandingBalance > 0) {
    console.warn(`Payment ₹${params.amount} exceeds outstanding balance ₹${summary.outstandingBalance}. Advance payment recorded.`);
  }

  const paymentId = await generateNextPaymentId();
  const now = new Date().toISOString();
  const pDate = params.paymentDate || now.split('T')[0];
  const pStatus = params.status || 'completed';

  const { data: inserted, error: insertErr } = await supabase
    .from('farmer_payments')
    .insert({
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
    })
    .select('*')
    .single();

  throwIfSupabaseError(insertErr, 'Failed recording farmer payment');

  await recordAuditLog({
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
      reference: params.transactionReference,
    },
  });

  return {
    ...(inserted as FarmerPayment),
    farmer_name: farmer.full_name,
  };
}

export async function getFarmerStatement(farmerId: string, startDate?: string, endDate?: string) {
  const supabase = getSupabaseClient();
  const { data: farmer, error: farmerErr } = await supabase
    .from('farmers')
    .select('*')
    .eq('farmer_id', farmerId)
    .maybeSingle();

  throwIfSupabaseError(farmerErr, 'Failed fetching farmer for statement');
  if (!farmer) {
    throw new Error(`Farmer '${farmerId}' not found.`);
  }

  let colQuery = supabase.from('collections').select('*').eq('farmer_id', farmerId);
  if (startDate) colQuery = colQuery.gte('collection_date', startDate);
  if (endDate) colQuery = colQuery.lte('collection_date', endDate);
  colQuery = colQuery.order('collection_date', { ascending: true }).order('id', { ascending: true });

  let payQuery = supabase
    .from('farmer_payments')
    .select('*')
    .eq('farmer_id', farmerId)
    .eq('status', 'completed');
  if (startDate) payQuery = payQuery.gte('payment_date', startDate);
  if (endDate) payQuery = payQuery.lte('payment_date', endDate);
  payQuery = payQuery.order('payment_date', { ascending: true }).order('id', { ascending: true });

  const [{ data: collections, error: colErr }, { data: payments, error: payErr }, summary] =
    await Promise.all([colQuery, payQuery, getFarmerFinancialSummary(farmerId)]);

  throwIfSupabaseError(colErr, 'Failed fetching statement collections');
  throwIfSupabaseError(payErr, 'Failed fetching statement payments');

  return {
    farmer,
    startDate: startDate || 'All Time',
    endDate: endDate || 'Present',
    generatedAt: new Date().toISOString(),
    collections: collections ?? [],
    payments: payments ?? [],
    summary,
  };
}
