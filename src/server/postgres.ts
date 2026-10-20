
import 'dotenv/config';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is missing from .env');
}

export const postgresPool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
});

export async function testPostgresConnection(): Promise<void> {
  const client = await postgresPool.connect();

  try {
    const result = await client.query(
      'SELECT current_database() AS database, NOW() AS server_time'
    );

    console.log('Supabase PostgreSQL connection successful.');
    console.log('Database:', result.rows[0].database);
  } finally {
    client.release();
  }
}
