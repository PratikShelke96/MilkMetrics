import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import path from 'node:path';

// Copies rows from the existing SQLite database into the matching, empty
// Supabase PostgreSQL tables. It does not delete or modify the SQLite database.
const tableOrder = [
  'farmers',
  'companies',
  'inventory_batches',
  'users',
  'procurement_rates',
  'collections',
  'quality_tests',
  'inventory_movements',
  'farmer_payments',
  'company_orders',
  'company_deliveries',
  'company_invoices',
  'company_receipts',
  'expenses',
  'audit_logs',
  'enquiries',
  'system_settings',
] as const;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing from .env');
}

const sqlitePath = path.resolve(
  process.cwd(),
  process.env.SQLITE_PATH || './data/milkmetrics.db',
);

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
const pool = new Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
  max: 2,
  connectionTimeoutMillis: 10000,
});

const quoteIdentifier = (name: string) => `"${name.replaceAll('"', '""')}"`;

async function main() {
  console.log(`Reading SQLite database: ${sqlitePath}`);
  const client = await pool.connect();

  try {
    // Safety check: do not mix with existing Supabase data or overwrite anything.
    for (const table of tableOrder) {
      const check = await client.query(
        `SELECT EXISTS (
          SELECT 1 FROM public.${quoteIdentifier(table)} LIMIT 1
        ) AS has_rows`,
      );
      if (check.rows[0].has_rows) {
        throw new Error(
          `Supabase table "${table}" is not empty. Stopping without copying any data. ` +
          'Do not clear it automatically; inspect the table first.',
        );
      }
    }

    await client.query('BEGIN');
    let totalRows = 0;

    for (const table of tableOrder) {
      const rows = sqlite
        .prepare(`SELECT * FROM ${quoteIdentifier(table)}`)
        .all() as Array<Record<string, unknown>>;

      if (rows.length === 0) {
        console.log(`${table}: 0 rows`);
        continue;
      }

      const columns = Object.keys(rows[0]);
      const columnSql = columns.map(quoteIdentifier).join(', ');
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
      const insertSql =
        `INSERT INTO public.${quoteIdentifier(table)} (${columnSql}) ` +
        `VALUES (${placeholders})`;

      for (const row of rows) {
        await client.query(insertSql, columns.map((column) => row[column]));
      }

      totalRows += rows.length;
      console.log(`${table}: copied ${rows.length} rows`);

      // Advance identity sequences to avoid collisions on future inserts.
      if (columns.includes('id')) {
        await client.query(
          `SELECT setval(
            pg_get_serial_sequence($1, 'id'),
            COALESCE((SELECT MAX(id) FROM public.${quoteIdentifier(table)}), 1),
            EXISTS (SELECT 1 FROM public.${quoteIdentifier(table)})
          )`,
          [`public.${table}`],
        );
      }
    }

    await client.query('COMMIT');
    console.log(`Migration completed successfully. Total rows copied: ${totalRows}`);
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Keep the original migration error.
    }
    throw error;
  } finally {
    client.release();
  }
}

try {
  await main();
} catch (error) {
  console.error(
    'Migration failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
} finally {
  sqlite.close();
  await pool.end();
}
