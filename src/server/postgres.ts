import 'dotenv/config';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    'DATABASE_URL is required. Configure the Supabase PostgreSQL connection string in your local .env file.'
  );
}

const useSupabasePooler = /pooler\.supabase\.com/i.test(connectionString);

export const postgresPool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX || 5),
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  ...(useSupabasePooler ? { keepAlive: true } : {}),
});

postgresPool.on('error', (error) => {
  console.error('Unexpected idle PostgreSQL client error:', error.message);
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: readonly unknown[] = []
): Promise<QueryResult<T>> {
  return postgresPool.query<T>(text, [...values]);
}

export async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await postgresPool.connect();

  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('PostgreSQL rollback failed:', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function testPostgresConnection(): Promise<{
  database: string;
  serverTime: string;
}> {
  const result = await query<{ database: string; server_time: string }>(
    'SELECT current_database() AS database, NOW()::text AS server_time'
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('PostgreSQL connection test returned no result.');
  }

  return { database: row.database, serverTime: row.server_time };
}

export async function closePostgresPool(): Promise<void> {
  await postgresPool.end();
}
