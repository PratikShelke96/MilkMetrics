import { getDatabase } from '../db.js';
import type { Company, CompanyOrder, CompanyDelivery, CompanyInvoice, CompanyReceipt, MilkType } from '../types.js';
import { deductBatchInventory } from './inventoryService.js';
import { recordAuditLog } from './auditService.js';

export function generateNextCompanyId(): string {
  const db = getDatabase();
  const row = db.prepare('SELECT company_id FROM companies ORDER BY id DESC LIMIT 1').get() as { company_id: string } | undefined;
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

export function generateNextOrderId(): string {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `ORD-${dateStr}-`;
  const row = db.prepare(`SELECT order_id FROM company_orders WHERE order_id LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { order_id: string } | undefined;
  if (!row || !row.order_id) return `${prefix}0001`;
  const seq = parseInt(row.order_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function generateNextDeliveryId(): string {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `DEL-${dateStr}-`;
  const row = db.prepare(`SELECT delivery_id FROM company_deliveries WHERE delivery_id LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { delivery_id: string } | undefined;
  if (!row || !row.delivery_id) return `${prefix}0001`;
  const seq = parseInt(row.delivery_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function generateNextInvoiceNumber(): string {
  const db = getDatabase();
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const row = db.prepare(`SELECT invoice_number FROM company_invoices WHERE invoice_number LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { invoice_number: string } | undefined;
  if (!row || !row.invoice_number) return `${prefix}0001`;
  const seq = parseInt(row.invoice_number.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function generateNextReceiptId(): string {
  const db = getDatabase();
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `REC-${dateStr}-`;
  const row = db.prepare(`SELECT receipt_id FROM company_receipts WHERE receipt_id LIKE ? ORDER BY id DESC LIMIT 1`).get(`${prefix}%`) as { receipt_id: string } | undefined;
  if (!row || !row.receipt_id) return `${prefix}0001`;
  const seq = parseInt(row.receipt_id.split('-')[2] || '0', 10) + 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function listCompanies(): (Company & {
  total_invoiced: number;
  total_received: number;
  outstanding_receivables: number;
  total_orders_count: number;
  pending_orders_count: number;
  total_ordered_litres: number;
  total_delivered_litres: number;
  pending_litres: number;
})[] {
  const db = getDatabase();
  const companies = db.prepare('SELECT * FROM companies ORDER BY id DESC').all() as unknown as Company[];

  return companies.map((comp) => {
    const summary = getCompanyFinancialSummary(comp.company_id);
    return {
      ...comp,
      total_invoiced: summary.totalInvoiced,
      total_received: summary.totalReceived,
      outstanding_receivables: summary.outstandingReceivables,
      total_orders_count: summary.totalOrdersCount,
      pending_orders_count: summary.pendingOrdersCount,
      total_ordered_litres: summary.totalOrderedLitres,
      total_delivered_litres: summary.totalDeliveredLitres,
      pending_litres: summary.pendingLitres,
    };
  });
}

export function getCompanyById(companyId: string): (Company & {
  total_invoiced: number;
  total_received: number;
  outstanding_receivables: number;
  total_orders_count: number;
  pending_orders_count: number;
  total_ordered_litres: number;
  total_delivered_litres: number;
  pending_litres: number;
}) | null {
  const db = getDatabase();
  const company = db.prepare('SELECT * FROM companies WHERE company_id = ?').get(companyId) as unknown as Company | undefined;
  if (!company) return null;
  const summary = getCompanyFinancialSummary(companyId);
  return {
    ...company,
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

export function createCompany(params: {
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
}): Company {
  if (!params.companyName || params.companyName.trim().length < 2) {
    throw new Error('Company name is required.');
  }
  if (!params.phoneNumber) {
    throw new Error('Contact phone number is required.');
  }

  const db = getDatabase();
  const companyId = generateNextCompanyId();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO companies (
      company_id, company_name, contact_person, phone_number, email,
      address, city, state, gstin, payment_terms, is_active, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    companyId,
    params.companyName.trim(),
    params.contactPerson.trim(),
    params.phoneNumber.trim(),
    params.email.trim(),
    params.address.trim(),
    params.city.trim(),
    params.state.trim(),
    params.gstin?.trim() || null,
    params.paymentTerms || 'Net 15 Days',
    params.notes?.trim() || null,
    now,
    now
  );

  recordAuditLog({
    action: 'COMPANY_CREATED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'companies',
    targetId: companyId,
    details: {
      companyName: params.companyName,
      city: params.city
    }
  });

  return getCompanyById(companyId)!;
}

/**
 * Creates a dispatch/delivery, atomically deducts stock from the specified batch,
 * updates order delivered quantity and status, and generates an invoice.
 */
export function createDeliveryAndInvoice(params: {
  orderId: string;
  batchId: string;
  deliveredQuantity: number;
  deliveryDate?: string;
  vehicleNumber?: string | null;
  dispatchNotes?: string | null;
  actorUsername: string;
  actorRole: string;
}): { delivery: CompanyDelivery; invoice: CompanyInvoice } {
  const db = getDatabase();

  const order = db.prepare('SELECT * FROM company_orders WHERE order_id = ?').get(params.orderId) as unknown as CompanyOrder | undefined;
  if (!order) {
    throw new Error(`Order '${params.orderId}' not found.`);
  }

  if (params.deliveredQuantity <= 0) {
    throw new Error('Delivered quantity must be greater than 0.');
  }

  const remainingOrderQty = Math.round((order.ordered_quantity - order.delivered_quantity) * 100) / 100;
  if (params.deliveredQuantity > (remainingOrderQty + 0.001)) {
    throw new Error(`Delivered quantity (${params.deliveredQuantity} L) exceeds remaining order requirement (${remainingOrderQty} L).`);
  }

  const deliveryId = generateNextDeliveryId();
  const invoiceNumber = generateNextInvoiceNumber();
  const now = new Date().toISOString();
  const dDate = params.deliveryDate || now.split('T')[0];

  // 1. Atomically deduct inventory from batch
  deductBatchInventory({
    batchId: params.batchId,
    quantityToDeduct: params.deliveredQuantity,
    referenceId: deliveryId,
    actorUsername: params.actorUsername,
    reason: `Dispatched to order ${params.orderId} (Delivery ${deliveryId})`,
  });

  // 2. Record delivery
  const totalAmount = Math.round(params.deliveredQuantity * order.selling_rate * 100) / 100;

  db.prepare(`
    INSERT INTO company_deliveries (
      delivery_id, order_id, company_id, batch_id, delivered_quantity,
      selling_rate, total_amount, delivery_date, vehicle_number,
      dispatch_notes, status, dispatched_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'delivered', ?, ?)
  `).run(
    deliveryId,
    params.orderId,
    order.company_id,
    params.batchId,
    params.deliveredQuantity,
    order.selling_rate,
    totalAmount,
    dDate,
    params.vehicleNumber || null,
    params.dispatchNotes || null,
    params.actorUsername,
    now
  );

  // 3. Update order record
  const newDelivered = Math.round((order.delivered_quantity + params.deliveredQuantity) * 100) / 100;
  const newOrderStatus = newDelivered >= order.ordered_quantity ? 'completed' : 'partially_delivered';

  db.prepare(`
    UPDATE company_orders SET
      delivered_quantity = ?,
      status = ?
    WHERE order_id = ?
  `).run(newDelivered, newOrderStatus, params.orderId);

  // 4. Generate invoice
  // Default due date: 15 days from delivery
  const dueDateObj = new Date(dDate);
  dueDateObj.setDate(dueDateObj.getDate() + 15);
  const dueDate = dueDateObj.toISOString().split('T')[0];

  db.prepare(`
    INSERT INTO company_invoices (
      invoice_number, company_id, order_id, delivery_id, invoice_date,
      due_date, milk_type, quantity, selling_rate, subtotal, tax_rate,
      tax_amount, total_amount, amount_received, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 0.0, ?, 0.0, 'unpaid', ?)
  `).run(
    invoiceNumber,
    order.company_id,
    params.orderId,
    deliveryId,
    dDate,
    dueDate,
    order.milk_type,
    params.deliveredQuantity,
    order.selling_rate,
    totalAmount,
    totalAmount,
    now
  );

  recordAuditLog({
    action: 'DELIVERY_AND_INVOICE_CREATED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'company_deliveries',
    targetId: deliveryId,
    details: {
      orderId: params.orderId,
      batchId: params.batchId,
      deliveredQuantity: params.deliveredQuantity,
      totalAmount,
      invoiceNumber
    }
  });

  const delivery = db.prepare('SELECT * FROM company_deliveries WHERE delivery_id = ?').get(deliveryId) as unknown as CompanyDelivery;
  const invoice = db.prepare('SELECT * FROM company_invoices WHERE invoice_number = ?').get(invoiceNumber) as unknown as CompanyInvoice;

  return { delivery, invoice };
}

export function createCompanyOrder(params: {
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
}): CompanyOrder & {
  order: CompanyOrder;
  delivery?: CompanyDelivery;
  invoice?: CompanyInvoice;
} {
  if (params.orderedQuantity <= 0) {
    throw new Error('Ordered quantity must be greater than 0.');
  }
  if (params.sellingRate <= 0) {
    throw new Error('Selling rate must be greater than 0.');
  }

  const db = getDatabase();
  const company = db.prepare('SELECT company_id, company_name FROM companies WHERE company_id = ?').get(params.companyId);
  if (!company) throw new Error(`Company '${params.companyId}' not found.`);

  const orderId = generateNextOrderId();
  const now = new Date().toISOString();
  const oDate = params.orderDate || now.split('T')[0];
  const eDate = params.expectedDeliveryDate || oDate;

  db.prepare(`
    INSERT INTO company_orders (
      order_id, company_id, milk_type, ordered_quantity, selling_rate,
      order_date, expected_delivery_date, delivered_quantity, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0.0, 'pending', ?)
  `).run(
    orderId,
    params.companyId,
    params.milkType,
    params.orderedQuantity,
    params.sellingRate,
    oDate,
    eDate,
    now
  );

  recordAuditLog({
    action: 'COMPANY_ORDER_CREATED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'company_orders',
    targetId: orderId,
    details: {
      companyId: params.companyId,
      orderedQuantity: params.orderedQuantity,
      sellingRate: params.sellingRate,
      milkType: params.milkType
    }
  });

  let deliveryResult: { delivery: CompanyDelivery; invoice: CompanyInvoice } | undefined;

  // Immediate dispatch if requested and batchId is provided
  if (params.dispatchImmediately && params.batchId) {
    deliveryResult = createDeliveryAndInvoice({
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

  const freshOrder = db.prepare('SELECT * FROM company_orders WHERE order_id = ?').get(orderId) as unknown as CompanyOrder;

  return {
    ...freshOrder,
    order: freshOrder,
    delivery: deliveryResult?.delivery,
    invoice: deliveryResult?.invoice,
  };
}

export function listCompanyOrders(companyId?: string): (CompanyOrder & { company_name: string })[] {
  const db = getDatabase();
  if (companyId) {
    return db.prepare(`
      SELECT o.*, c.company_name 
      FROM company_orders o
      JOIN companies c ON o.company_id = c.company_id
      WHERE o.company_id = ?
      ORDER BY o.id DESC
    `).all(companyId) as unknown as (CompanyOrder & { company_name: string })[];
  }
  return db.prepare(`
    SELECT o.*, c.company_name 
    FROM company_orders o
    JOIN companies c ON o.company_id = c.company_id
    ORDER BY o.id DESC
  `).all() as unknown as (CompanyOrder & { company_name: string })[];
}

export function listDeliveries(companyId?: string): (CompanyDelivery & { company_name: string })[] {
  const db = getDatabase();
  if (companyId) {
    return db.prepare(`
      SELECT d.*, c.company_name
      FROM company_deliveries d
      JOIN companies c ON d.company_id = c.company_id
      WHERE d.company_id = ?
      ORDER BY d.id DESC
    `).all(companyId) as unknown as (CompanyDelivery & { company_name: string })[];
  }
  return db.prepare(`
    SELECT d.*, c.company_name
    FROM company_deliveries d
    JOIN companies c ON d.company_id = c.company_id
    ORDER BY d.id DESC
  `).all() as unknown as (CompanyDelivery & { company_name: string })[];
}

export function listInvoices(companyId?: string): (CompanyInvoice & { company_name: string })[] {
  const db = getDatabase();
  if (companyId) {
    return db.prepare(`
      SELECT i.*, c.company_name
      FROM company_invoices i
      JOIN companies c ON i.company_id = c.company_id
      WHERE i.company_id = ?
      ORDER BY i.id DESC
    `).all(companyId) as unknown as (CompanyInvoice & { company_name: string })[];
  }
  return db.prepare(`
    SELECT i.*, c.company_name
    FROM company_invoices i
    JOIN companies c ON i.company_id = c.company_id
    ORDER BY i.id DESC
  `).all() as unknown as (CompanyInvoice & { company_name: string })[];
}

export function recordCompanyReceipt(params: {
  invoiceNumber: string;
  amount: number;
  paymentMethod: string;
  paymentDate?: string;
  referenceNumber?: string | null;
  notes?: string | null;
  actorUsername: string;
  actorRole: string;
}): CompanyReceipt {
  if (params.amount <= 0) {
    throw new Error('Receipt amount must be greater than zero.');
  }

  const db = getDatabase();
  const invoice = db.prepare('SELECT * FROM company_invoices WHERE invoice_number = ?').get(params.invoiceNumber) as unknown as CompanyInvoice | undefined;
  if (!invoice) {
    throw new Error(`Invoice '${params.invoiceNumber}' not found.`);
  }

  const receiptId = generateNextReceiptId();
  const now = new Date().toISOString();
  const pDate = params.paymentDate || now.split('T')[0];

  // Insert receipt
  db.prepare(`
    INSERT INTO company_receipts (
      receipt_id, company_id, invoice_number, payment_date, amount,
      payment_method, reference_number, recorded_by, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    receiptId,
    invoice.company_id,
    params.invoiceNumber,
    pDate,
    params.amount,
    params.paymentMethod,
    params.referenceNumber || null,
    params.actorUsername,
    params.notes || null,
    now
  );

  // Update invoice amount received and status
  const newReceived = Math.round((invoice.amount_received + params.amount) * 100) / 100;
  const newStatus = newReceived >= invoice.total_amount ? 'paid' : 'partially_paid';

  db.prepare(`
    UPDATE company_invoices SET
      amount_received = ?,
      status = ?
    WHERE invoice_number = ?
  `).run(newReceived, newStatus, params.invoiceNumber);

  recordAuditLog({
    action: 'COMPANY_RECEIPT_RECORDED',
    actorUsername: params.actorUsername,
    actorRole: params.actorRole,
    targetType: 'company_receipts',
    targetId: receiptId,
    details: {
      invoiceNumber: params.invoiceNumber,
      amount: params.amount,
      method: params.paymentMethod,
      newReceived,
      status: newStatus
    }
  });

  return db.prepare('SELECT * FROM company_receipts WHERE receipt_id = ?').get(receiptId) as unknown as CompanyReceipt;
}

export function listCompanyReceipts(companyId?: string): (CompanyReceipt & { company_name: string })[] {
  const db = getDatabase();
  if (companyId) {
    return db.prepare(`
      SELECT r.*, c.company_name
      FROM company_receipts r
      JOIN companies c ON r.company_id = c.company_id
      WHERE r.company_id = ?
      ORDER BY r.id DESC
    `).all(companyId) as unknown as (CompanyReceipt & { company_name: string })[];
  }
  return db.prepare(`
    SELECT r.*, c.company_name
    FROM company_receipts r
    JOIN companies c ON r.company_id = c.company_id
    ORDER BY r.id DESC
  `).all() as unknown as (CompanyReceipt & { company_name: string })[];
}

export function getCompanyFinancialSummary(companyId: string): {
  totalInvoiced: number;
  totalReceived: number;
  outstandingReceivables: number;
  totalOrdersCount: number;
  pendingOrdersCount: number;
  totalOrderedLitres: number;
  totalDeliveredLitres: number;
  pendingLitres: number;
} {
  const db = getDatabase();

  const invoiceStats = db.prepare(`
    SELECT 
      COALESCE(SUM(total_amount), 0) as total_invoiced,
      COALESCE(SUM(amount_received), 0) as total_received
    FROM company_invoices
    WHERE company_id = ? AND status != 'cancelled'
  `).get(companyId) as { total_invoiced: number; total_received: number };

  const deliveryStats = db.prepare(`
    SELECT 
      COALESCE(SUM(delivered_quantity), 0) as total_delivered
    FROM company_deliveries
    WHERE company_id = ? AND status = 'delivered'
  `).get(companyId) as { total_delivered: number };

  const orderStats = db.prepare(`
    SELECT 
      COUNT(*) as count_orders,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN 1 ELSE 0 END), 0) as pending_orders,
      COALESCE(SUM(ordered_quantity), 0) as total_ordered,
      COALESCE(SUM(delivered_quantity), 0) as delivered_from_orders,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN (ordered_quantity - delivered_quantity) ELSE 0 END), 0) as pending_qty
    FROM company_orders
    WHERE company_id = ? AND status != 'cancelled'
  `).get(companyId) as {
    count_orders: number;
    pending_orders: number;
    total_ordered: number;
    delivered_from_orders: number;
    pending_qty: number;
  };

  const totalInvoiced = Math.round(invoiceStats.total_invoiced * 100) / 100;
  const totalReceived = Math.round(invoiceStats.total_received * 100) / 100;
  const outstanding = Math.max(0, Math.round((totalInvoiced - totalReceived) * 100) / 100);

  return {
    totalInvoiced,
    totalReceived,
    outstandingReceivables: outstanding,
    totalOrdersCount: orderStats.count_orders,
    pendingOrdersCount: orderStats.pending_orders,
    totalOrderedLitres: Math.round(orderStats.total_ordered * 100) / 100,
    totalDeliveredLitres: Math.round((deliveryStats.total_delivered || orderStats.delivered_from_orders) * 100) / 100,
    pendingLitres: Math.round(orderStats.pending_qty * 100) / 100,
  };
}
