import 'dotenv/config';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is missing. Add your private Supabase PostgreSQL URI to .env.');
  process.exit(1);
}

const expectedTables = [
  'users',
  'farmers',
  'procurement_rates',
  'collections',
  'quality_tests',
  'inventory_batches',
  'inventory_movements',
  'farmer_payments',
  'companies',
  'company_orders',
  'company_deliveries',
  'company_invoices',
  'company_receipts',
  'expenses',
  'audit_logs',
  'enquiries',
  'system_settings',
] as const;

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 1,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 5000,
});

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');

    const server = await client.query<{
      database: string;
      server_time: string;
      user_name: string;
    }>(
      'SELECT current_database() AS database, NOW()::text AS server_time, current_user AS user_name',
    );

    const tables = await client.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const present = new Set(tables.rows.map((row) => row.table_name));
    const missing = expectedTables.filter((table) => !present.has(table));

    const counts: Record<string, number> = {};
    for (const table of expectedTables) {
      if (!present.has(table)) continue;
      const result = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public."${table}"`,
      );
      counts[table] = Number(result.rows[0]?.count ?? 0);
    }

    await client.query('ROLLBACK');

    console.log('Supabase connection: SUCCESS');
    console.log(`Database: ${server.rows[0]?.database}`);
    console.log(`Connected role: ${server.rows[0]?.user_name}`);
    console.log(`Server time: ${server.rows[0]?.server_time}`);
    console.log(`Expected tables found: ${expectedTables.length - missing.length}/${expectedTables.length}`);
    if (missing.length) {
      console.error('Missing tables:', missing.join(', '));
      process.exitCode = 1;
    } else {
      console.log('Schema table check: SUCCESS');
    }
    console.log('Table row counts (read-only check):');
    for (const [table, count] of Object.entries(counts)) {
      console.log(`  ${table}: ${count}`);
    }
    console.log('No data was inserted, updated, or deleted by this check.');
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Supabase connection/schema check: FAILED');
  console.error(error instanceof Error ? error.message : 'Unknown error');
  console.error('Check that DATABASE_URL is correct, the database is reachable, and your network permits the connection.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
