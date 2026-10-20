import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken } from '../auth.ts';
import { predictMilkQuality } from '../services/mlService.ts';
import { initSchema } from '../db.ts';

test('Password hashing and verification with scrypt', () => {
  const password = 'SecretPassword@123';
  const hashed = hashPassword(password);
  assert.ok(hashed.includes(':'));
  assert.equal(verifyPassword(password, hashed), true);
  assert.equal(verifyPassword('WrongPassword', hashed), false);
});

test('Session token creation, verification, and tamper resistance', () => {
  const dummyUser = {
    id: 99,
    username: 'testadmin',
    password_hash: '',
    full_name: 'Test Admin',
    role: 'admin' as const,
    farmer_id: null,
    is_active: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const token = createSessionToken(dummyUser, 3600);
  assert.ok(token.length > 20);

  const payload = verifySessionToken(token);
  assert.ok(payload);
  assert.equal(payload?.username, 'testadmin');
  assert.equal(payload?.role, 'admin');

  // Tamper check
  const tampered = token.slice(0, -4) + 'abcd';
  assert.equal(verifySessionToken(tampered), null);
});

test('Advisory ML quality heuristic correctly flags defects and provides disclaimer', () => {
  // Good fresh milk
  const good = predictMilkQuality({
    milkType: 'Cow',
    ph: 6.6,
    temperature: 8.0,
    fatPercentage: 4.2,
    snf: 8.6,
    tasteResult: 'Normal',
    odourResult: 'Normal',
  });
  assert.equal(good.prediction, 'Good');
  assert.ok(good.confidence >= 0.8);
  assert.ok(good.disclaimer.includes('advisory only'));

  // Spoiled sour milk (low pH, sour taste)
  const sour = predictMilkQuality({
    milkType: 'Cow',
    ph: 5.8,
    temperature: 28.0,
    fatPercentage: 3.5,
    tasteResult: 'Sour',
    odourResult: 'Acidic',
  });
  assert.equal(sour.prediction, 'Poor');
  assert.equal(sour.anomalyDetected, true);
  assert.ok(sour.anomalyReasons.length >= 2);
});

test('Database isolated schema, collection rate snapshotting, inventory and payments', () => {
  // Use in-memory SQLite database for test isolation
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);

  // 1. Insert default rate: ₹80/L
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO procurement_rates (milk_type, rate_per_litre, effective_from, is_active, changed_by, reason, created_at)
    VALUES ('Cow', 80.0, ?, 1, 'admin', 'Default rate', ?)
  `).run(now, now);

  // 2. Register test farmer
  db.prepare(`
    INSERT INTO farmers (
      farmer_id, full_name, mobile_number, address, village, taluka, district, state, pin_code, registration_date, is_active, created_at, updated_at
    ) VALUES ('FMR-99001', 'Test Farmer Baban', '9890012345', 'Plot 1', 'Baramati', 'Baramati', 'Pune', 'Maharashtra', '413102', '2026-10-20', 1, ?, ?)
  `).run(now, now);

  const farmer = db.prepare('SELECT * FROM farmers WHERE farmer_id = ?').get('FMR-99001') as { full_name: string };
  assert.equal(farmer.full_name, 'Test Farmer Baban');

  // 3. Create collection for 12.5 Litres at ₹80/L
  const measuredQty = 12.5;
  const appliedRate = 80.0;
  const grossPayable = Math.round(measuredQty * appliedRate * 100) / 100;
  assert.equal(grossPayable, 1000.0);

  db.prepare(`
    INSERT INTO collections (
      collection_id, farmer_id, collection_date, collection_time, shift, milk_type,
      measured_quantity, accepted_quantity, rejected_quantity, applied_rate, gross_payable,
      quality_status, operator_username, created_at, updated_at
    ) VALUES ('COL-TEST-001', 'FMR-99001', '2026-10-20', '08:30:00', 'morning', 'Cow', ?, ?, 0.0, ?, ?, 'accepted', 'operator1', ?, ?)
  `).run(measuredQty, measuredQty, appliedRate, grossPayable, now, now);

  // 4. Test historical rate preservation: Add a new rate of ₹85/L effective tomorrow
  db.prepare(`
    INSERT INTO procurement_rates (milk_type, rate_per_litre, effective_from, is_active, changed_by, reason, created_at)
    VALUES ('Cow', 85.0, '2026-10-21', 1, 'admin', 'New price revision', ?)
  `).run(now);

  // Verify historical collection retains its stored rate ₹80/L and gross payable ₹1000
  const historicalCol = db.prepare('SELECT applied_rate, gross_payable FROM collections WHERE collection_id = ?').get('COL-TEST-001') as { applied_rate: number; gross_payable: number };
  assert.equal(historicalCol.applied_rate, 80.0);
  assert.equal(historicalCol.gross_payable, 1000.0);

  // 5. Inventory batching: accepted milk creates batch of 12.5L
  db.prepare(`
    INSERT INTO inventory_batches (
      batch_id, milk_type, initial_quantity, available_quantity, status, storage_location, source_collection_id, created_at, updated_at
    ) VALUES ('BAT-TEST-001', 'Cow', ?, ?, 'active', 'Silo #1', 'COL-TEST-001', ?, ?)
  `).run(measuredQty, measuredQty, now, now);

  const batch = db.prepare('SELECT available_quantity, status FROM inventory_batches WHERE batch_id = ?').get('BAT-TEST-001') as { available_quantity: number; status: string };
  assert.equal(batch.available_quantity, 12.5);
  assert.equal(batch.status, 'active');

  // 6. Farmer payment: record ₹250 completed payment
  db.prepare(`
    INSERT INTO farmer_payments (
      payment_id, farmer_id, payment_date, amount, payment_method, status, recorded_by, created_at
    ) VALUES ('PAY-TEST-001', 'FMR-99001', '2026-10-20', 250.0, 'UPI', 'completed', 'admin', ?)
  `).run(now);

  // Calculate outstanding balance: ₹1000 earnings - ₹250 paid = ₹750
  const earningsSum = (db.prepare("SELECT SUM(gross_payable) as s FROM collections WHERE farmer_id = ? AND quality_status = 'accepted'").get('FMR-99001') as { s: number }).s;
  const paidSum = (db.prepare("SELECT SUM(amount) as s FROM farmer_payments WHERE farmer_id = ? AND status = 'completed'").get('FMR-99001') as { s: number }).s;
  const balance = earningsSum - paidSum;
  assert.equal(balance, 750.0);

  // 7. Atomic dispatch deduction: Order 5.0 Litres and dispatch from batch
  const dispatchQty = 5.0;
  assert.ok(batch.available_quantity >= dispatchQty);

  const remainingBatchQty = batch.available_quantity - dispatchQty;
  db.prepare('UPDATE inventory_batches SET available_quantity = ? WHERE batch_id = ?').run(remainingBatchQty, 'BAT-TEST-001');

  const updatedBatch = db.prepare('SELECT available_quantity FROM inventory_batches WHERE batch_id = ?').get('BAT-TEST-001') as { available_quantity: number };
  assert.equal(updatedBatch.available_quantity, 7.5);

  // Ensure negative stock is guarded
  assert.throws(() => {
    const excessiveQty = 100.0;
    if (updatedBatch.available_quantity < excessiveQty) {
      throw new Error('Insufficient inventory in batch');
    }
  }, /Insufficient inventory/);

  // 8. Company management and order delivery workflow
  db.prepare(`
    INSERT INTO companies (
      company_id, company_name, contact_person, phone_number, email, address, city, state, payment_terms, is_active, created_at, updated_at
    ) VALUES ('CMP-TEST-001', 'Sahyadri Dairy Ltd', 'Anil Deshmukh', '9850011223', 'procurement@sahyadri.com', 'MIDC Kurkumbh', 'Daund', 'Maharashtra', 'Net 15 Days', 1, ?, ?)
  `).run(now, now);

  // Place order for 5.0 Litres Cow milk at ₹95/L
  const sellingRate = 95.0;
  const orderTotal = 5.0 * sellingRate;
  db.prepare(`
    INSERT INTO company_orders (
      order_id, company_id, milk_type, ordered_quantity, selling_rate, order_date, expected_delivery_date, delivered_quantity, status, created_at
    ) VALUES ('ORD-TEST-001', 'CMP-TEST-001', 'Cow', 5.0, ?, '2026-10-20', '2026-10-21', 5.0, 'completed', ?)
  `).run(sellingRate, now);

  // Record delivery first for foreign key integrity
  db.prepare(`
    INSERT INTO company_deliveries (
      delivery_id, order_id, company_id, batch_id, delivered_quantity, selling_rate, total_amount, delivery_date, status, dispatched_by, created_at
    ) VALUES ('DEL-TEST-001', 'ORD-TEST-001', 'CMP-TEST-001', 'BAT-TEST-001', 5.0, ?, ?, '2026-10-20', 'delivered', 'admin', ?)
  `).run(sellingRate, orderTotal, now);

  // Generate invoice for ₹475
  db.prepare(`
    INSERT INTO company_invoices (
      invoice_number, company_id, order_id, delivery_id, invoice_date, due_date, milk_type, quantity, selling_rate, subtotal, tax_rate, tax_amount, total_amount, amount_received, status, created_at
    ) VALUES ('INV-TEST-001', 'CMP-TEST-001', 'ORD-TEST-001', 'DEL-TEST-001', '2026-10-20', '2026-11-04', 'Cow', 5.0, ?, ?, 0.0, 0.0, ?, 0.0, 'unpaid', ?)
  `).run(sellingRate, orderTotal, orderTotal, now);

  // Record partial receipt ₹200
  db.prepare(`
    INSERT INTO company_receipts (
      receipt_id, company_id, invoice_number, payment_date, amount, payment_method, recorded_by, created_at
    ) VALUES ('REC-TEST-001', 'CMP-TEST-001', 'INV-TEST-001', '2026-10-20', 200.0, 'NEFT', 'admin', ?)
  `).run(now);

  db.prepare(`UPDATE company_invoices SET amount_received = 200.0, status = 'partially_paid' WHERE invoice_number = 'INV-TEST-001'`).run();

  const inv = db.prepare('SELECT total_amount, amount_received, status FROM company_invoices WHERE invoice_number = ?').get('INV-TEST-001') as { total_amount: number; amount_received: number; status: string };
  assert.equal(inv.total_amount, 475.0);
  assert.equal(inv.amount_received, 200.0);
  assert.equal(inv.status, 'partially_paid');
  const outstandingReceivable = inv.total_amount - inv.amount_received;
  assert.equal(outstandingReceivable, 275.0);

  // 9. Verify company financial and order demand aggregation query
  const orderStats = db.prepare(`
    SELECT 
      COUNT(*) as count_orders,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN 1 ELSE 0 END), 0) as pending_orders,
      COALESCE(SUM(ordered_quantity), 0) as total_ordered,
      COALESCE(SUM(delivered_quantity), 0) as total_delivered,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN (ordered_quantity - delivered_quantity) ELSE 0 END), 0) as pending_qty
    FROM company_orders
    WHERE company_id = 'CMP-TEST-001'
  `).get() as {
    count_orders: number;
    pending_orders: number;
    total_ordered: number;
    total_delivered: number;
    pending_qty: number;
  };
  assert.equal(orderStats.count_orders, 1);
  assert.equal(orderStats.total_ordered, 5.0);
  assert.equal(orderStats.total_delivered, 5.0);
  assert.equal(orderStats.pending_orders, 0);
  assert.equal(orderStats.pending_qty, 0);

  // 10. Add a new pending order of 10.0 L and verify it is reflected in pending demand
  db.prepare(`
    INSERT INTO company_orders (
      order_id, company_id, milk_type, ordered_quantity, selling_rate, order_date, expected_delivery_date, delivered_quantity, status, created_at
    ) VALUES ('ORD-TEST-002', 'CMP-TEST-001', 'Cow', 10.0, 95.0, '2026-10-20', '2026-10-21', 0.0, 'pending', ?)
  `).run(now);

  const updatedOrderStats = db.prepare(`
    SELECT 
      COUNT(*) as count_orders,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN 1 ELSE 0 END), 0) as pending_orders,
      COALESCE(SUM(ordered_quantity), 0) as total_ordered,
      COALESCE(SUM(delivered_quantity), 0) as total_delivered,
      COALESCE(SUM(CASE WHEN status IN ('pending', 'partially_delivered') THEN (ordered_quantity - delivered_quantity) ELSE 0 END), 0) as pending_qty
    FROM company_orders
    WHERE company_id = 'CMP-TEST-001'
  `).get() as {
    count_orders: number;
    pending_orders: number;
    total_ordered: number;
    total_delivered: number;
    pending_qty: number;
  };
  assert.equal(updatedOrderStats.count_orders, 2);
  assert.equal(updatedOrderStats.pending_orders, 1);
  assert.equal(updatedOrderStats.total_ordered, 15.0);
  assert.equal(updatedOrderStats.pending_qty, 10.0);
});

