import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { initMongoDB } from './db';
import authRouter from './routes/auth';
import apiRouter from './routes/api';

const app = express();

app.use(cors({
  origin: true,
  credentials: true,
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Lazily initialize database on serverless invocation safely
let dbInitPromise: Promise<void> | null = null;
app.use(async (_req: Request, _res: Response, next: NextFunction) => {
  try {
    if (!dbInitPromise) {
      dbInitPromise = initMongoDB();
    }
    await dbInitPromise;
  } catch (e) {
    console.error('Serverless DB initialization notice:', e);
  }
  next();
});

// Mount API routes at /api/auth, /auth, and Netlify function path to guarantee route matching on all deployment environments
app.use('/.netlify/functions/api/auth', authRouter);
app.use('/api/auth', authRouter);
app.use('/auth', authRouter);

app.use('/.netlify/functions/api', apiRouter);
app.use('/api', apiRouter);
app.use('/', apiRouter);

// Health check endpoints
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

import serverless from 'serverless-http';

export const handler = serverless(app);
export default app;
