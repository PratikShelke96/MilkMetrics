import express from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { apiRouter } from './routes/api.js';
import { ensureSupabaseSeeded, isSupabaseConfigured } from './supabase.js';

dotenv.config();

let seedInitialized = false;

export function createApiApp() {
  const app = express();

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Lazily ensure baseline seed data exists in Supabase once per server/function instance
  app.use('/api', async (req, _res, next) => {
    if (!seedInitialized && req.path !== '/health' && isSupabaseConfigured()) {
      try {
        await ensureSupabaseSeeded();
        seedInitialized = true;
      } catch (err) {
        console.warn('Supabase seed check warning:', (err as Error).message);
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'MilkMetrics',
      db_mode: 'supabase',
      supabase_configured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRouter);

  return app;
}
