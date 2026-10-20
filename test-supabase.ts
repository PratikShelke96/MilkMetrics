import { testPostgresConnection, postgresPool } from './src/server/postgres.js';

try {
  await testPostgresConnection();
} catch (error) {
  console.error(
    'Connection failed:',
    error instanceof Error ? error.message : 'Unknown error'
  );
  process.exitCode = 1;
} finally {
  await postgresPool.end();
}
