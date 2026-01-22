import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';

import { env } from './env.js';
import { prisma } from './db.js';
import { requireAuth } from './auth.js';

import { householdsRouter } from './routes/households.js';
import { meRouter } from './routes/me.js';
import { statusRouter } from './routes/status.js';
import { cyclesRouter } from './routes/cycles.js';
import { offersRouter } from './routes/offers.js';
import { historyRouter } from './routes/history.js';
import { rotationRouter } from './routes/rotation.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { bootstrapHousehold } from './services/bootstrap.js';

const app = express();
app.use(express.json());

// Static frontend
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// API
app.use('/api/households', householdsRouter);
app.use('/api', authRouter);
app.use('/api', publicRouter);
app.use('/api/me', requireAuth, meRouter);
app.use('/api/status', requireAuth, statusRouter);
app.use('/api/cycles', requireAuth, cyclesRouter);
app.use('/api/history', requireAuth, historyRouter);
app.use('/api', requireAuth, offersRouter);
app.use('/api', requireAuth, rotationRouter);

// SPA fallback (avoid intercepting API calls)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Error handler
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Invalid request', details: err.issues });
  }

  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  await bootstrapHousehold();
  app.listen(env.PORT, () => {
    console.log(`Bathroom Scheduler running on http://localhost:${env.PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});

async function shutdown() {
  try {
    await prisma.$disconnect();
  } finally {
    process.exit(0);
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
