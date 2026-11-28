import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import dotenv from 'dotenv';
import { apiRouter } from './src/server/routes/api.js';
import { ensureSupabaseSeeded, isSupabaseConfigured } from './src/server/supabase.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Healthcheck endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'MilkMetrics',
    db_mode: 'supabase',
    supabase_configured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Mount API router
app.use('/api', apiRouter);

// Vite middleware or static serving
async function startServer() {
  if (isSupabaseConfigured()) {
    try {
      await ensureSupabaseSeeded();
      console.log('Connected to Supabase PostgreSQL backend.');
    } catch (err) {
      console.warn('Supabase seed check warning:', (err as Error).message);
    }
  } else {
    console.warn(
      'Supabase credentials missing: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.'
    );
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MilkMetrics Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MilkMetrics server:', err);
  process.exit(1);
});
