import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { hashPassword } from './auth.js';

let dbInstance: DatabaseSync | null = null;

export function getDatabase(customPath?: string): DatabaseSync {
  if (customPath) {
    const db = new DatabaseSync(customPath);
    db.exec('PRAGMA foreign_keys = ON;');
    initSchema(db);
    return db;
  }

  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = process.env.SQLITE_PATH || './data/milkmetrics.db';
  const resolvedPath = path.resolve(process.cwd(), dbPath);
  const dir = path.dirname(resolvedPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new DatabaseSync(resolvedPath);
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  initSchema(dbInstance);
  seedInitialData(dbInstance);
  return dbInstance;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'operator', 'farmer')),
      farmer_id TEXT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS farmers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farmer_id TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      address TEXT NOT NULL,
      village TEXT NOT NULL,
      taluka TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      pin_code TEXT NOT NULL,
      registration_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      emergency_contact TEXT NULL,
      notes TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS procurement_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      milk_type TEXT NOT NULL,
      rate_per_litre REAL NOT NULL,
      effective_from TEXT NOT NULL,
      effective_to TEXT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      changed_by TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id TEXT UNIQUE NOT NULL,
      farmer_id TEXT NOT NULL REFERENCES farmers(farmer_id),
      collection_date TEXT NOT NULL,
      collection_time TEXT NOT NULL,
      shift TEXT NOT NULL CHECK(shift IN ('morning', 'evening')),
      milk_type TEXT NOT NULL CHECK(milk_type IN ('Cow', 'Buffalo', 'Mixed')),
      measured_quantity REAL NOT NULL,
      accepted_quantity REAL NOT NULL DEFAULT 0.0,
      rejected_quantity REAL NOT NULL DEFAULT 0.0,
      applied_rate REAL NOT NULL,
      gross_payable REAL NOT NULL DEFAULT 0.0,
      quality_status TEXT NOT NULL CHECK(quality_status IN ('pending', 'accepted', 'partially_accepted', 'rejected', 'cancelled')),
      operator_username TEXT NOT NULL,
      notes TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quality_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id TEXT UNIQUE NOT NULL REFERENCES collections(collection_id),
      ph REAL NULL,
      temperature REAL NULL,
      fat_percentage REAL NULL,
      snf REAL NULL,
      taste_result TEXT NULL,
      odour_result TEXT NULL,
      turbidity TEXT NULL,
      colour TEXT NULL,
      prediction_output TEXT NULL,
      prediction_confidence REAL NULL,
      decision TEXT NOT NULL CHECK(decision IN ('pending', 'accepted', 'partially_accepted', 'rejected')),
      rejection_reason TEXT NULL,
      tester_username TEXT NOT NULL,
      tested_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT UNIQUE NOT NULL,
      milk_type TEXT NOT NULL,
      initial_quantity REAL NOT NULL,
      available_quantity REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'depleted', 'expired')),
      storage_location TEXT NOT NULL DEFAULT 'Cold Storage Silo #1',
      source_collection_id TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      movement_id TEXT UNIQUE NOT NULL,
      batch_id TEXT NOT NULL REFERENCES inventory_batches(batch_id),
      movement_type TEXT NOT NULL CHECK(movement_type IN ('inward_collection', 'outward_dispatch', 'adjustment_loss', 'adjustment_gain')),
      quantity REAL NOT NULL,
      reference_id TEXT NULL,
      reason TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farmer_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id TEXT UNIQUE NOT NULL,
      farmer_id TEXT NOT NULL REFERENCES farmers(farmer_id),
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('Cash', 'Bank Transfer', 'UPI')),
      transaction_reference TEXT NULL,
      status TEXT NOT NULL CHECK(status IN ('completed', 'pending', 'failed', 'cancelled')),
      recorded_by TEXT NOT NULL,
      notes TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id TEXT UNIQUE NOT NULL,
      company_name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      email TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      gstin TEXT NULL,
      payment_terms TEXT NOT NULL DEFAULT 'Net 15 Days',
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT UNIQUE NOT NULL,
      company_id TEXT NOT NULL REFERENCES companies(company_id),
      milk_type TEXT NOT NULL,
      ordered_quantity REAL NOT NULL,
      selling_rate REAL NOT NULL,
      order_date TEXT NOT NULL,
      expected_delivery_date TEXT NOT NULL,
      delivered_quantity REAL NOT NULL DEFAULT 0.0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'partially_delivered', 'completed', 'cancelled')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_id TEXT UNIQUE NOT NULL,
      order_id TEXT NOT NULL REFERENCES company_orders(order_id),
      company_id TEXT NOT NULL REFERENCES companies(company_id),
      batch_id TEXT NOT NULL REFERENCES inventory_batches(batch_id),
      delivered_quantity REAL NOT NULL,
      selling_rate REAL NOT NULL,
      total_amount REAL NOT NULL,
      delivery_date TEXT NOT NULL,
      vehicle_number TEXT NULL,
      dispatch_notes TEXT NULL,
      status TEXT NOT NULL DEFAULT 'delivered' CHECK(status IN ('delivered', 'in_transit', 'cancelled')),
      dispatched_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT UNIQUE NOT NULL,
      company_id TEXT NOT NULL REFERENCES companies(company_id),
      order_id TEXT NOT NULL REFERENCES company_orders(order_id),
      delivery_id TEXT NOT NULL REFERENCES company_deliveries(delivery_id),
      invoice_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      milk_type TEXT NOT NULL,
      quantity REAL NOT NULL,
      selling_rate REAL NOT NULL,
      subtotal REAL NOT NULL,
      tax_rate REAL NOT NULL DEFAULT 0.0,
      tax_amount REAL NOT NULL DEFAULT 0.0,
      total_amount REAL NOT NULL,
      amount_received REAL NOT NULL DEFAULT 0.0,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'partially_paid', 'paid', 'cancelled')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id TEXT UNIQUE NOT NULL,
      company_id TEXT NOT NULL REFERENCES companies(company_id),
      invoice_number TEXT NOT NULL REFERENCES company_invoices(invoice_number),
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      reference_number TEXT NULL,
      recorded_by TEXT NOT NULL,
      notes TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_id TEXT UNIQUE NOT NULL,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      reference TEXT NULL,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      actor_username TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      ip_address TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Optimized Indexes for high performance queries
    CREATE INDEX IF NOT EXISTS idx_collections_farmer_date ON collections (farmer_id, collection_date);
    CREATE INDEX IF NOT EXISTS idx_collections_status ON collections (quality_status);
    CREATE INDEX IF NOT EXISTS idx_payments_farmer ON farmer_payments (farmer_id, status);
    CREATE INDEX IF NOT EXISTS idx_batches_status ON inventory_batches (status, milk_type);
    CREATE INDEX IF NOT EXISTS idx_orders_company ON company_orders (company_id, status);
    CREATE INDEX IF NOT EXISTS idx_invoices_company ON company_invoices (company_id, status);
    CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs (created_at);
  `);
}

function seedInitialData(db: DatabaseSync): void {
  // Check if default procurement rate exists
  const countRates = (db.prepare('SELECT COUNT(*) as count FROM procurement_rates').get() as { count: number }).count;
  if (countRates === 0) {
    const now = new Date().toISOString();
    const insertRate = db.prepare(`
      INSERT INTO procurement_rates (milk_type, rate_per_litre, effective_from, is_active, changed_by, reason, created_at)
      VALUES (?, ?, ?, 1, 'system', 'Default baseline procurement rate', ?)
    `);
    insertRate.run('Cow', 80.0, now, now);
    insertRate.run('Buffalo', 80.0, now, now);
    insertRate.run('Mixed', 80.0, now, now);
  }

  // Check if any admin user exists
  const countUsers = (db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number }).count;
  if (countUsers === 0) {
    const now = new Date().toISOString();
    const adminPassHash = hashPassword('Admin@123');
    const insertAdmin = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, is_active, created_at, updated_at)
      VALUES (?, ?, ?, 'admin', 1, ?, ?)
    `);
    insertAdmin.run('admin', adminPassHash, 'System Administrator', now, now);

    // Operator demo account
    const opPassHash = hashPassword('Operator@123');
    insertAdmin.run('operator1', opPassHash, 'Rajesh Patil (Shift Incharge)', now, now);
  }

  // Seed initial system settings
  const settingsCount = (db.prepare('SELECT COUNT(*) as count FROM system_settings').get() as { count: number }).count;
  if (settingsCount === 0) {
    const now = new Date().toISOString();
    const insertSetting = db.prepare('INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)');
    insertSetting.run('business_name', 'MilkMetrics Dairy Operations', now);
    insertSetting.run('default_rate', '80.00', now);
    insertSetting.run('timezone', 'Asia/Kolkata', now);
    insertSetting.run('currency_symbol', '₹', now);
    insertSetting.run('center_code', 'CC-PUNE-01', now);
    insertSetting.run('contact_phone', '+91 98220 12345', now);
    insertSetting.run('contact_email', 'operations@milkmetrics.in', now);
  }

  // Seed sample real farmers and baseline data if farmers table is empty
  const countFarmers = (db.prepare('SELECT COUNT(*) as count FROM farmers').get() as { count: number }).count;
  if (countFarmers === 0) {
    const now = new Date().toISOString();
    const insertFarmer = db.prepare(`
      INSERT INTO farmers (farmer_id, full_name, mobile_number, address, village, taluka, district, state, pin_code, registration_date, is_active, emergency_contact, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `);

    insertFarmer.run('FMR-00001', 'Ramesh Tukaram Shinde', '9822011001', 'Gat No. 42, River Bank', 'Shirwal', 'Khandala', 'Satara', 'Maharashtra', '412801', '2026-01-10', '9822011002', 'Grade A Holstein Friesian cows', now, now);
    insertFarmer.run('FMR-00002', 'Sunita Balasaheb Deshmukh', '9822011003', 'Near Primary School', 'Morgaon', 'Baramati', 'Pune', 'Maharashtra', '412304', '2026-01-15', '9822011004', 'Murrah Buffaloes herd', now, now);
    insertFarmer.run('FMR-00003', 'Anand Vithalrao Kadam', '9822011005', 'Plot 12, Kisan Nagar', 'Nira', 'Purandar', 'Pune', 'Maharashtra', '412102', '2026-02-01', '9822011006', 'High quality indigenous Gir cows', now, now);
    insertFarmer.run('FMR-00004', 'Dnyaneshwar Maruti Jagtap', '9822011007', 'Mhaswad Road', 'Saswad', 'Purandar', 'Pune', 'Maharashtra', '412301', '2026-02-20', null, 'Daily morning and evening regular', now, now);

    // Create a linked farmer user account for FMR-00001 so they can log into the farmer portal
    const farmerPassHash = hashPassword('Farmer@123');
    const insertUser = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, farmer_id, is_active, created_at, updated_at)
      VALUES (?, ?, ?, 'farmer', ?, 1, ?, ?)
    `);
    insertUser.run('farmer1', farmerPassHash, 'Ramesh Tukaram Shinde', 'FMR-00001', now, now);

    // Seed buyer dairy company
    const insertCompany = db.prepare(`
      INSERT INTO companies (company_id, company_name, contact_person, phone_number, email, address, city, state, gstin, payment_terms, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    insertCompany.run('CMP-00001', 'Sahyadri Agro & Dairy Products Ltd.', 'Vikramaditya Mane', '9850022334', 'procurement@sahyadridairy.com', 'MIDC Kurkumbh, Sector B', 'Daund', 'Maharashtra', '27AAACS1234F1Z5', 'Net 15 Days', now, now);
    insertCompany.run('CMP-00002', 'Panchamrut Foods & Milk Union', 'Meera Kulkarni', '9850044556', 'supply@panchamrutdairy.org', 'Baramati Industrial Area', 'Baramati', 'Maharashtra', '27AABCP5678G2Z3', 'Net 7 Days', now, now);
  }
}
