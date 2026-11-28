import crypto from 'node:crypto';
import { getSupabaseClient, throwIfSupabaseError } from '../supabase.js';
import type { Company, CompanyOrder, CompanyDelivery, CompanyInvoice, CompanyReceipt, MilkType } from '../types.js';
import { recordAuditLog } from './auditService.js';

export async function generateNextCompanyId(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data: row, error } = await supabase
    .from('companies')
    .select('company_id')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating company ID');
  if (!row || !row.company_id) {
    return 'CMP-00001';
  }
  const match = row.company_id.match(/CMP-(\d+)/);
  if (match && match[1]) {
    const nextNum = parseInt(match[1], 10) + 1;
    return `CMP-${String(nextNum).padStart(5, '0')}`;
  }
  return `CMP-${Date.now().toString().slice(-5)}`;
}

export async function generateNextOrderId(): Promise<string> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `ORD-${dateStr}-`;
  const { data: row, error } = await supabase
    .from('company_orders')
    .select('order_id')
    .like('order_id', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating order ID');
  if (!row || !row.order_id) return `${prefix}0001`;
  const seq = parseInt(row.order_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export async function generateNextDeliveryId(): Promise<string> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `DEL-${dateStr}-`;
  const { data: row, error } = await supabase
    .from('company_deliveries')
    .select('delivery_id')
    .like('delivery_id', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating delivery ID');
  if (!row || !row.delivery_id) return `${prefix}0001`;
  const seq = parseInt(row.delivery_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export async function generateNextInvoiceNumber(): Promise<string> {
  const supabase = getSupabaseClient();
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const { data: row, error } = await supabase
    .from('company_invoices')
    .select('invoice_number')
    .like('invoice_number', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating invoice number');
  if (!row || !row.invoice_number) return `${prefix}0001`;
  const seq = parseInt(row.invoice_number.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export async function generateNextReceiptId(): Promise<string> {
  const supabase = getSupabaseClient();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `REC-${dateStr}-`;
  const { data: row, error } = await supabase
    .from('company_receipts')
    .select('receipt_id')
    .like('receipt_id', `${prefix}%`)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed generating receipt ID');
  if (!row || !row.receipt_id) return `${prefix}0001`;
  const seq = parseInt(row.receipt_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

type CompanySummaryFields = {
  total_invoiced: number;
  total_received: number;
  outstanding_receivables: number;
  total_orders_count: number;
  pending_orders_count: number;
  total_ordered_litres: number;
  total_delivered_litres: number;
  pending_litres: number;
};

export async function listCompanies(): Promise<(Company & CompanySummaryFields)[]> {
  const supabase = getSupabaseClient();

  const [
    { data: companies, error: compErr },
    { data: invoices, error: invErr },
    { data: deliveries, error: delErr },
    { data: orders, error: ordErr },
  ] = await Promise.all([
    supabase.from('companies').select('*').order('id', { ascending: false }),
    supabase.from('company_invoices').select('company_id, total_amount, amount_received, status').neq('status', 'cancelled'),
    supabase.from('company_deliveries').select('company_id, delivered_quantity, status').eq('status', 'delivered'),
    supabase.from('company_orders').select('company_id, ordered_quantity, delivered_quantity, status').neq('status', 'cancelled'),
  ]);

  throwIfSupabaseError(compErr, 'Failed listing companies');
  throwIfSupabaseError(invErr, 'Failed aggregating company invoices');
  throwIfSupabaseError(delErr, 'Failed aggregating company deliveries');
  throwIfSupabaseError(ordErr, 'Failed aggregating company orders');

  const invMap = new Map<string, { invoiced: number; received: number }>();
  for (const inv of invoices ?? []) {
    const entry = invMap.get(inv.company_id) || { invoiced: 0, received: 0 };
    entry.invoiced += Number(inv.total_amount || 0);
    entry.received += Number(inv.amount_received || 0);
    invMap.set(inv.company_id, entry);
  }

  const delMap = new Map<string, number>();
  for (const d of deliveries ?? []) {
    delMap.set(d.company_id, (delMap.get(d.company_id) || 0) + Number(d.delivered_quantity || 0));
  }

  const ordMap = new Map<
    string,
    { count: number; pendingCount: number; ordered: number; delivered: number; pendingQty: number }
  >();
  for (const o of orders ?? []) {
    const entry = ordMap.get(o.company_id) || {
      count: 0,
      pendingCount: 0,
      ordered: 0,
      delivered: 0,
      pendingQty: 0,
    };
    const ordQty = Number(o.ordered_quantity || 0);
    const delQty = Number(o.delivered_quantity || 0);
    entry.count += 1;
    entry.ordered += ordQty;
    entry.delivered += delQty;
    if (o.status === 'pending' || o.status === 'partially_delivered') {
      entry.pendingCount += 1;
      entry.pendingQty += Math.max(0, ordQty - delQty);
    }
    ordMap.set(o.company_id, entry);
  }

  return ((companies ?? []) as Company[]).map((comp) => {
    const inv = invMap.get(comp.company_id) || { invoiced: 0, received: 0 };
    const totalInvoiced = Math.round(inv.invoiced * 100) / 100;
    const totalReceived = Math.round(inv.received * 100) / 100;
    const ord = ordMap.get(comp.company_id) || {
      count: 0,
      pendingCount: 0,
      ordered: 0,
      delivered: 0,
      pendingQty: 0,
    };
    const deliveredFromDel = delMap.get(comp.company_id) || 0;

    return {
      ...comp,
      total_invoiced: totalInvoiced,
      total_received: totalReceived,
      outstanding_receivables: Math.max(0, Math.round((totalInvoiced - totalReceived) * 100) / 100),
      total_orders_count: ord.count,
      pending_orders_count: ord.pendingCount,
      total_ordered_litres: Math.round(ord.ordered * 100) / 100,
      total_delivered_litres: Math.round((deliveredFromDel || ord.delivered) * 100) / 100,
      pending_litres: Math.round(ord.pendingQty * 100) / 100,
    };
  });
}

export async function getCompanyById(companyId: string): Promise<(Company & CompanySummaryFields) | null> {
  const supabase = getSupabaseClient();
  const { data: company, error } = await supabase
    .from('companies')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();

  throwIfSupabaseError(error, 'Failed fetching company');
  if (!company) return null;

  const summary = await getCompanyFinancialSummary(companyId);
  return {
    ...(company as Company),
    total_invoiced: summary.totalInvoiced,
    total_received: summary.totalReceived,
    outstanding_receivables: summary.outstandingReceivables,
    total_orders_count: summary.totalOrdersCount,
    pending_orders_count: summary.pendingOrdersCount,
    total_ordered_litres: summary.totalOrderedLitres,
    total_delivered_litres: summary.totalDeliveredLitres,
    pending_litres: summary.pendingLitres,
  };
}

export async function createCompany(params: {
  companyName: string;
  contactPerson: string;
  phoneNumber: string;
  email: string;
  address: string;
  city: string;
  state: string;
  gstin?: string | null;
  paymentTerms?: string;
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): Promise<Company> {
  if (!params.companyName || params.companyName.trim().length < 2) {
    throw new Error('Company name is required.');
  }
  if (!params.phoneNumber) {
    throw new Error('Contact phone number is required.');
  }

  const supabase = getSupabaseClient();
  const companyId = await generateNextCompanyId();
  const now = new Date().toISOString();

  const { error } = await supabase.from('companies').insert({
    company_id: companyId,
    company_name: params.companyName.trim(),
    contact_person: params.contactPerson.trim(),
    phone_number: params.phoneNumber.trim(),
    email: params.email.trim(),
    address: params.address.trim(),
    city: params.city.trim(),
    state: params.state.trim(),
    gstin: params.gstin?.trim() || null,
    payment_terms: params.paymentTerms || 'Net 15 Days',
    is_active: 1,
    notes: params.notes?.trim() || null,
    created_at: now,
    updated_at: now,
  });

  throwIfSupabaseError(error, 'Failed creating company');

  await recordAuditLog({
    action: 'COMPANY_CREATED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'companies',
    targetId: companyId,
    details: {
      companyName: params.companyName,
      city: params.city,
    },
  });

  return (await getCompanyById(companyId))!;
}

export async function createDeliveryAndInvoice(params: {
  orderId: string;
  batchId: string;
  deliveredQuantity: number;
  deliveryDate?: string;
  vehicleNumber?: string | null;
  dispatchNotes?: string | null;
  actorUsername: string;
  actorRole: string;
}): Promise<{ delivery: CompanyDelivery; invoice: CompanyInvoice }> {
  if (typeof params.deliveredQuantity !== 'number' || isNaN(params.deliveredQuantity) || params.deliveredQuantity <= 0) {
    throw new Error('Delivered quantity must be greater than 0.');
  }

  const supabase = getSupabaseClient();
  const [deliveryId, invoiceNumber] = await Promise.all([
    generateNextDeliveryId(),
    generateNextInvoiceNumber(),
  ]);

  const now = new Date().toISOString();
  const dDate = params.deliveryDate || now.split('T')[0];
  const dueDateObj = new Date(dDate);
  dueDateObj.setDate(dueDateObj.getDate() + 15);
  const dueDate = dueDateObj.toISOString().split('T')[0];
  const movId = `MOV-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const { data, error } = await supabase.rpc('dispatch_delivery_and_invoice', {
    p_order_id: params.orderId,
    p_batch_id: params.batchId,
    p_delivered_quantity: params.deliveredQuantity,
    p_delivery_id: deliveryId,
    p_invoice_number: invoiceNumber,
    p_movement_id: movId,
    p_delivery_date: dDate,
    p_due_date: dueDate,
    p_vehicle_number: params.vehicleNumber || null,
    p_dispatch_notes: params.dispatchNotes || null,
    p_actor_username: params.actorUsername,
    p_actor_role: params.actorRole,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as { delivery: CompanyDelivery; invoice: CompanyInvoice };
}

export async function createCompanyOrder(params: {
  companyId: string;
  milkType: MilkType;
  orderedQuantity: number;
  sellingRate: number;
  orderDate?: string;
  expectedDeliveryDate?: string;
  dispatchImmediately?: boolean;
  batchId?: string;
  vehicleNumber?: string;
  dispatchNotes?: string;
  actorUsername: string;
  actorRole: string;
}): Promise<
  CompanyOrder & {
    order: CompanyOrder;
    delivery?: CompanyDelivery;
    invoice?: CompanyInvoice;
  }
> {
  if (typeof params.orderedQuantity !== 'number' || isNaN(params.orderedQuantity) || params.orderedQuantity <= 0) {
    throw new Error('Ordered quantity must be greater than 0.');
  }
  if (typeof params.sellingRate !== 'number' || isNaN(params.sellingRate) || params.sellingRate <= 0) {
    throw new Error('Selling rate must be greater than 0.');
  }

  const supabase = getSupabaseClient();
  const { data: company, error: compErr } = await supabase
    .from('companies')
    .select('company_id, company_name')
    .eq('company_id', params.companyId)
    .maybeSingle();

  throwIfSupabaseError(compErr, 'Failed checking company');
  if (!company) throw new Error(`Company '${params.companyId}' not found.`);

  const orderId = await generateNextOrderId();
  const now = new Date().toISOString();
  const oDate = params.orderDate || now.split('T')[0];
  const eDate = params.expectedDeliveryDate || oDate;

  const { error: insertErr } = await supabase.from('company_orders').insert({
    order_id: orderId,
    company_id: params.companyId,
    milk_type: params.milkType,
    ordered_quantity: params.orderedQuantity,
    selling_rate: params.sellingRate,
    order_date: oDate,
    expected_delivery_date: eDate,
    delivered_quantity: 0.0,
    status: 'pending',
    created_at: now,
  });

  throwIfSupabaseError(insertErr, 'Failed creating company order');

  await recordAuditLog({
    action: 'COMPANY_ORDER_CREATED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'company_orders',
    targetId: orderId,
    details: {
      companyId: params.companyId,
      orderedQuantity: params.orderedQuantity,
      sellingRate: params.sellingRate,
      milkType: params.milkType,
    },
  });

  let deliveryResult: { delivery: CompanyDelivery; invoice: CompanyInvoice } | undefined;

  if (params.dispatchImmediately && params.batchId) {
    deliveryResult = await createDeliveryAndInvoice({
      orderId,
      batchId: params.batchId,
      deliveredQuantity: params.orderedQuantity,
      deliveryDate: oDate,
      vehicleNumber: params.vehicleNumber,
      dispatchNotes: params.dispatchNotes || 'Immediate fulfillment upon order creation',
      actorUsername: params.actorUsername,
      actorRole: params.actorRole,
    });
  }

  const { data: freshOrder, error: fetchErr } = await supabase
    .from('company_orders')
    .select('*')
    .eq('order_id', orderId)
    .single();

  throwIfSupabaseError(fetchErr, 'Failed fetching created order');

  const typedOrder = freshOrder as CompanyOrder;
  return {
    ...typedOrder,
    order: typedOrder,
    delivery: deliveryResult?.delivery,
    invoice: deliveryResult?.invoice,
  };
}

function mapCompanyJoin<T>(row: any): T & { company_name: string } {
  const { companies, ...rest } = row;
  const companyName = Array.isArray(companies) ? companies[0]?.company_name : companies?.company_name;
  return {
    ...(rest as T),
    company_name: companyName || '',
  };
}

export async function listCompanyOrders(companyId?: string): Promise<(CompanyOrder & { company_name: string })[]> {
  const supabase = getSupabaseClient();
  let query = supabase.from('company_orders').select('*, companies!inner(company_name)');
  if (companyId) query = query.eq('company_id', companyId);

  const { data, error } = await query.order('id', { ascending: false });
  throwIfSupabaseError(error, 'Failed listing company orders');
  return (data ?? []).map((r) => mapCompanyJoin<CompanyOrder>(r));
}

export async function listDeliveries(companyId?: string): Promise<(CompanyDelivery & { company_name: string })[]> {
  const supabase = getSupabaseClient();
  let query = supabase.from('company_deliveries').select('*, companies!inner(company_name)');
  if (companyId) query = query.eq('company_id', companyId);

  const { data, error } = await query.order('id', { ascending: false });
  throwIfSupabaseError(error, 'Failed listing company deliveries');
  return (data ?? []).map((r) => mapCompanyJoin<CompanyDelivery>(r));
}

export async function listInvoices(companyId?: string): Promise<(CompanyInvoice & { company_name: string })[]> {
  const supabase = getSupabaseClient();
  let query = supabase.from('company_invoices').select('*, companies!inner(company_name)');
  if (companyId) query = query.eq('company_id', companyId);

  const { data, error } = await query.order('id', { ascending: false });
  throwIfSupabaseError(error, 'Failed listing company invoices');
  return (data ?? []).map((r) => mapCompanyJoin<CompanyInvoice>(r));
}

export async function recordCompanyReceipt(params: {
  invoiceNumber: string;
  amount: number;
  paymentMethod: string;
  paymentDate?: string;
  referenceNumber?: string | null;
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): Promise<CompanyReceipt> {
  if (typeof params.amount !== 'number' || isNaN(params.amount) || params.amount <= 0) {
    throw new Error('Receipt amount must be greater than zero.');
  }

  const supabase = getSupabaseClient();
  const receiptId = await generateNextReceiptId();
  const now = new Date().toISOString();
  const pDate = params.paymentDate || now.split('T')[0];

  const { data, error } = await supabase.rpc('record_company_receipt_atomic', {
    p_receipt_id: receiptId,
    p_invoice_number: params.invoiceNumber,
    p_amount: params.amount,
    p_payment_method: params.paymentMethod,
    p_payment_date: pDate,
    p_reference_number: params.referenceNumber || null,
    p_notes: params.notes || null,
    p_actor_username: params.actorUsername,
    p_actor_role: params.actorRole,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as CompanyReceipt;
}

export async function listCompanyReceipts(companyId?: string): Promise<(CompanyReceipt & { company_name: string })[]> {
  const supabase = getSupabaseClient();
  let query = supabase.from('company_receipts').select('*, companies!inner(company_name)');
  if (companyId) query = query.eq('company_id', companyId);

  const { data, error } = await query.order('id', { ascending: false });
  throwIfSupabaseError(error, 'Failed listing company receipts');
  return (data ?? []).map((r) => mapCompanyJoin<CompanyReceipt>(r));
}

export async function getCompanyFinancialSummary(companyId: string): Promise<{
  totalInvoiced: number;
  totalReceived: number;
  outstandingReceivables: number;
  totalOrdersCount: number;
  pendingOrdersCount: number;
  totalOrderedLitres: number;
  totalDeliveredLitres: number;
  pendingLitres: number;
}> {
  const supabase = getSupabaseClient();

  const [
    { data: invoices, error: invErr },
    { data: deliveries, error: delErr },
    { data: orders, error: ordErr },
  ] = await Promise.all([
    supabase
      .from('company_invoices')
      .select('total_amount, amount_received')
      .eq('company_id', companyId)
      .neq('status', 'cancelled'),
    supabase
      .from('company_deliveries')
      .select('delivered_quantity')
      .eq('company_id', companyId)
      .eq('status', 'delivered'),
    supabase
      .from('company_orders')
      .select('ordered_quantity, delivered_quantity, status')
      .eq('company_id', companyId)
      .neq('status', 'cancelled'),
  ]);

  throwIfSupabaseError(invErr, 'Failed fetching company invoices summary');
  throwIfSupabaseError(delErr, 'Failed fetching company deliveries summary');
  throwIfSupabaseError(ordErr, 'Failed fetching company orders summary');

  let totalInvoicedRaw = 0;
  let totalReceivedRaw = 0;
  for (const inv of invoices ?? []) {
    totalInvoicedRaw += Number(inv.total_amount || 0);
    totalReceivedRaw += Number(inv.amount_received || 0);
  }

  let totalDeliveredRaw = 0;
  for (const d of deliveries ?? []) {
    totalDeliveredRaw += Number(d.delivered_quantity || 0);
  }

  let pendingOrders = 0;
  let totalOrderedRaw = 0;
  let deliveredFromOrdersRaw = 0;
  let pendingQtyRaw = 0;
  for (const o of orders ?? []) {
    const ordQty = Number(o.ordered_quantity || 0);
    const delQty = Number(o.delivered_quantity || 0);
    totalOrderedRaw += ordQty;
    deliveredFromOrdersRaw += delQty;
    if (o.status === 'pending' || o.status === 'partially_delivered') {
      pendingOrders += 1;
      pendingQtyRaw += Math.max(0, ordQty - delQty);
    }
  }

  const totalInvoiced = Math.round(totalInvoicedRaw * 100) / 100;
  const totalReceived = Math.round(totalReceivedRaw * 100) / 100;
  const outstanding = Math.max(0, Math.round((totalInvoiced - totalReceived) * 100) / 100);

  return {
    totalInvoiced,
    totalReceived,
    outstandingReceivables: outstanding,
    totalOrdersCount: (orders ?? []).length,
    pendingOrdersCount: pendingOrders,
    totalOrderedLitres: Math.round(totalOrderedRaw * 100) / 100,
    totalDeliveredLitres: Math.round((totalDeliveredRaw || deliveredFromOrdersRaw) * 100) / 100,
    pendingLitres: Math.round(pendingQtyRaw * 100) / 100,
  };
}
