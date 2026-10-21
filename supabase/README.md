# Supabase PostgreSQL migration

MilkMetrics is being migrated to Supabase-managed PostgreSQL. The API must not fall back to SQLite: a missing `DATABASE_URL` is a startup error.

## 1. Create the database schema

1. Create a Supabase project.
2. Open **SQL Editor** in the Supabase dashboard.
3. Run `supabase/migrations/001_initial_schema.sql`.
4. Confirm the core tables exist under **Table Editor**.

The migration creates the operational schema and a default ₹80/L rate. It deliberately does not create demo users, farmers, or companies.

## 2. Configure the backend

Create a local `.env` file (never commit it):

```env
DATABASE_URL=postgresql://postgres.<project-ref>:<database-password>@<pooler-host>:6543/postgres?sslmode=require
SECRET_KEY=replace-with-a-long-random-secret
NODE_ENV=development
```

Use the exact connection string shown by Supabase **Connect**. For a deployed Node server, use the recommended session pooler connection string when required by the host's IPv4/network support. Keep the database password and `SECRET_KEY` private.

## 3. Verify the live connection (read-only)

1. Copy `.env.example` to `.env` in the repository root.
2. Replace the placeholder `DATABASE_URL` with the exact URI from Supabase **Connect**. URL-encode special characters in the password if required by the URI format.
3. From the project directory, run:

   ```bash
   npm run db:check
   ```

This opens a PostgreSQL connection, verifies the expected public tables, and prints their row counts. It does not insert, update, or delete application data. If the command fails, inspect the error locally; never post the full connection URI or password in an issue or chat.

## 4. Existing SQLite data

Do not delete `data/milkmetrics.db` until the migration has been validated and backed up. The existing `migrate-sqlite-to-supabase.ts` script expects the destination tables to exist and to be empty. Run it only after checking the current script, the source database path, table counts, and target project. The migration must be treated as a one-time data transfer, not a runtime database fallback.

## 5. Current migration status

- [x] Initial PostgreSQL schema and indexes added.
- [x] PostgreSQL connection/query/transaction helpers added.
- [ ] Refactor all service functions and API handlers to asynchronous PostgreSQL queries.
- [ ] Replace synchronous SQLite authentication checks and audit writes.
- [ ] Update test fixtures to use an isolated PostgreSQL database.
- [ ] Run type-check, tests, and a live Supabase smoke test.
- [ ] Remove `node:sqlite`, SQLite initialization/seeding, and SQLite-only scripts after data verification.

**Do not deploy this branch as the finished migration yet.** Until the remaining checklist is complete, existing API services still use SQLite.
