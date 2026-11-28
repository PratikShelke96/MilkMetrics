import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { createApiApp } from './src/server/app.js';
import { ensureSupabaseSeeded, isSupabaseConfigured } from './src/server/supabase.js';

dotenv.config();

const app = createApiApp();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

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
