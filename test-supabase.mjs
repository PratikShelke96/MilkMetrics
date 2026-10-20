
import pg from "pg";

const { Client } = pg;

async function testConnection() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString || connectionString.includes("YOUR_SUPABASE")) {
    console.error("DATABASE_URL is missing or has not been configured in .env.");
    process.exitCode = 1;
    return;
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();

    const result = await client.query(`
      SELECT current_database() AS database_name, NOW() AS server_time
    `);

    console.log("SUCCESS: Connected to Supabase PostgreSQL.");
    console.log("Database:", result.rows[0].database_name);
    console.log("Server time:", result.rows[0].server_time);
    console.log("No data was changed.");
  } catch {
    console.error(
      "Connection failed. Check your DATABASE_URL, password, network, and Supabase SSL settings."
    );
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

testConnection();
