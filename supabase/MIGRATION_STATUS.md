# SQLite to Supabase PostgreSQL migration status

## Current state

- The PostgreSQL connection helper is in `src/server/postgres.ts` and requires `DATABASE_URL`.
- The initial PostgreSQL schema is in `supabase/migrations/001_initial_schema.sql`.
- This is a staged migration branch. The live application is **not yet PostgreSQL-only**: `server.ts`, authentication, API routes, and the service layer still call the synchronous `node:sqlite` database API.
- Do not deploy this branch as a completed Supabase migration or point production traffic at it yet.

## Remaining work (required before switching runtime)

1. Reconcile the PostgreSQL migration schema against every table, constraint, default, and index in `src/server/db.ts`.
2. Convert authentication/session checks and all SQL in `src/server/routes/api.ts` to asynchronous PostgreSQL queries using numbered parameters (`$1`, `$2`, ...).
3. Convert every service in `src/server/services/` from synchronous `DatabaseSync.prepare().get/all/run` to PostgreSQL queries. Use transactions for collection acceptance, inventory movements, deliveries/invoices, payments, and receipts so partial updates cannot occur.
4. Review and test `migrate-sqlite-to-supabase.ts` against the final schema. Back up the SQLite database and verify row counts and key totals before importing.
5. Update server startup and health checks to verify PostgreSQL connectivity; remove runtime initialization of SQLite only after all callers are migrated.
6. Add/update tests for login and role checks, farmer collections, quality decisions, inventory stock guards, payments, company deliveries/invoices, and reports.
7. Run `npm run lint`, `npm test`, and a live Supabase smoke test with a private local `.env` before merging.

## Connection configuration

Set `DATABASE_URL` in a local `.env` file using the Supabase PostgreSQL connection details. Never commit the file or paste the connection string into chat. Use a Supabase pooler connection for serverless deployments when appropriate.

## Business rule to preserve

The default procurement rate is ₹80 per litre for Cow, Buffalo, and Mixed milk. Existing historical collection rows must keep their recorded `applied_rate`; do not recalculate past farmer earnings from the current rate.
