import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';
import type { Config } from './config.js';
import { HttpError, errorHandler } from './http.js';
import { authModule } from './modules/auth.js';
import { exerciseDbModule } from './modules/exercise-db.js';
import { catalogModule } from './modules/catalog.js';
import { sessionsModule } from './modules/sessions.js';
import { progressModule } from './modules/progress.js';
import { associationsModule } from './modules/associations.js';
import { programsModule } from './modules/programs.js';
import { calendarModule } from './modules/calendar.js';
export async function createApp(pool: pg.Pool, config: Config) {
  const app = express(); app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy:{directives:{imgSrc:["'self'","data:","https://static.exercisedb.dev","https://raw.githubusercontent.com/yuhonas/free-exercise-db/"]}}}));
  app.use((req,res,next) => {
    res.locals.requestId = randomUUID(); res.setHeader('X-Request-ID',res.locals.requestId);
    const start = Date.now();
    if (config.NODE_ENV !== 'test') res.on('finish', () => console.log(JSON.stringify({ requestId: res.locals.requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now()-start })));
    next();
  });
  app.use('/api', (_req,res,next) => { res.setHeader('Cache-Control','no-store'); next(); });
  app.use(express.json({ limit: '16kb' })); app.use(cookieParser());
  app.get('/api/v1/health', async (_req,res) => { await pool.query('SELECT 1'); res.json({ status: 'ok' }); });
  app.use('/api/v1', (req,_res,next) => {
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('Origin') !== config.APP_ORIGIN) throw new HttpError(403,'ORIGIN_INVALID','Originea cererii nu este permisă.');
    next();
  });
  const auth = await authModule(pool, config);
  app.use('/api/v1', auth.router);
  app.use('/api/v1', auth.requireAuth, (req,res,next) => {
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) return auth.requireCsrf(req,res,next);
    next();
  }, exerciseDbModule(), catalogModule(pool), associationsModule(pool), programsModule(pool), calendarModule(pool), sessionsModule(pool), progressModule(pool));
  app.use('/api', () => { throw new HttpError(404,'NOT_FOUND','Endpoint-ul nu a fost găsit.'); });
  const frontend = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
  if (existsSync(frontend)) {
    app.use(express.static(frontend));
    app.get('/{*path}', (_req,res) => res.sendFile(`${frontend}/index.html`));
  }
  app.use(errorHandler); return app;
}
