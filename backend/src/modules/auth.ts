import { Router, type RequestHandler } from 'express';
import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import type pg from 'pg';
import { z } from 'zod';
import type { Config } from '../config.js';
import { HttpError } from '../http.js';
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (password: string, salt: string) => new Promise<Buffer>((resolve,reject) => scryptCallback(password,salt,64,options,(error,key) => error ? reject(error) : resolve(key)));
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
async function verifyPassword(password: string, hash: string) {
  const [, salt, stored] = hash.split('$');
  const key = await scrypt(password, salt);
  return timingSafeEqual(key, Buffer.from(stored, 'hex'));
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const userColumns = 'id, email, display_name AS "displayName", timezone, EXISTS(SELECT 1 FROM trainers WHERE user_id=users.id) AS "isTrainer"';
const timezone = z.string().max(80).refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }, 'Fus orar invalid.');
const profileSchema = z.object({ displayName: z.string().trim().min(1, 'Introdu numele.').max(80), timezone });
const credentials = z.object({ email: z.email('Email invalid.').max(254).trim().toLowerCase(), password: z.string().min(1).max(128) });
export async function authModule(pool: pg.Pool, config: Config) {
  const router = Router();
  const cookie = { httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/api/v1' };
  const csrfFor = (id: string) => createHmac('sha256', config.JWT_SECRET).update(`csrf:${id}`).digest('hex');
  const requireAuth: RequestHandler = async (req, res, next) => {
    let payload: jwt.JwtPayload;
    try {
      const verified = jwt.verify(req.cookies?.pushr_session ?? '', config.JWT_SECRET, { algorithms: ['HS256'], issuer: 'pushr', audience: 'pushr-web' });
      if (typeof verified === 'string' || typeof verified.sub !== 'string' || typeof verified.sid !== 'string' || !z.uuid().safeParse(verified.sub).success || !z.uuid().safeParse(verified.sid).success) throw new Error();
      payload = verified;
    } catch { throw new HttpError(401, 'UNAUTHENTICATED', 'Autentifică-te pentru a continua.'); }
    const { rows } = await pool.query(`SELECT u.id, u.email, u.display_name AS "displayName", u.timezone, EXISTS(SELECT 1 FROM trainers WHERE user_id=u.id) AS "isTrainer", s.id AS "sessionId", s.csrf_token_hash AS "csrfHash"
      FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.user_id=$2 AND s.revoked_at IS NULL AND s.expires_at>now()`, [payload.sid, payload.sub]);
    if (!rows[0]) throw new HttpError(401, 'UNAUTHENTICATED', 'Sesiunea a expirat. Autentifică-te din nou.');
    res.locals.auth = rows[0]; next();
  };
  const requireCsrf: RequestHandler = (req, res, next) => {
    const token = req.get('X-CSRF-Token');
    if (!token || digest(token) !== res.locals.auth.csrfHash) throw new HttpError(403, 'CSRF_INVALID', 'Sesiunea formularului este invalidă. Reîncarcă pagina.');
    next();
  };
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Prea multe încercări. Reîncearcă în 15 minute.' }, requestId: res.locals.requestId }) });
  router.post('/auth/register', limiter, async (req, res) => {
    const input = credentials.extend({ displayName: profileSchema.shape.displayName, password: z.string().min(12, 'Parola trebuie să aibă minimum 12 caractere.').max(128) }).strict().parse(req.body);
    const passwordHash = await hashPassword(input.password);
    const { rows } = await pool.query(`INSERT INTO users(email,password_hash,display_name) VALUES($1,$2,$3) RETURNING ${userColumns}`, [input.email, passwordHash, input.displayName]);
    res.status(201).json(rows[0]);
  });
  // A fixed dummy hash keeps unknown-email login on the same expensive hashing path.
  const dummyHash = await hashPassword(randomBytes(32).toString('hex'));
  router.post('/auth/login', limiter, async (req, res) => {
    const input = credentials.strict().parse(req.body);
    const { rows } = await pool.query(`SELECT ${userColumns}, password_hash FROM users WHERE email=$1`, [input.email]);
    const user = rows[0];
    const valid = await verifyPassword(input.password, user?.password_hash ?? dummyHash);
    if (!user || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email sau parolă incorectă.');
    const sid = randomUUID(); const csrfToken = csrfFor(sid);
    await pool.query("INSERT INTO auth_sessions(id,user_id,expires_at,csrf_token_hash) VALUES($1,$2,now()+interval '60 minutes',$3)", [sid,user.id,digest(csrfToken)]);
    const token = jwt.sign({ sid }, config.JWT_SECRET, { algorithm: 'HS256', subject: user.id, expiresIn: '60m', issuer: 'pushr', audience: 'pushr-web' });
    res.cookie('pushr_session', token, { ...cookie, maxAge: 60 * 60 * 1000 });
    const { password_hash: _hash, ...publicUser } = user;
    res.json({ user: publicUser, csrfToken });
  });
  router.get('/auth/csrf', requireAuth, (_req, res) => res.json({ csrfToken: csrfFor(res.locals.auth.sessionId) }));
  router.post('/auth/logout', requireAuth, requireCsrf, async (_req, res) => {
    await pool.query('UPDATE auth_sessions SET revoked_at=now() WHERE id=$1', [res.locals.auth.sessionId]);
    res.clearCookie('pushr_session', cookie).status(204).end();
  });
  router.get('/me', requireAuth, (_req, res) => {
    const { id,email,displayName,timezone,isTrainer } = res.locals.auth; res.json({ id,email,displayName,timezone,isTrainer });
  });
  router.put('/me/trainer', requireAuth, requireCsrf, async (req,res) => {
    z.object({}).strict().parse(req.body ?? {});
    const {id,email,displayName,timezone} = res.locals.auth;
    await pool.query('INSERT INTO trainers(user_id) VALUES($1) ON CONFLICT DO NOTHING',[id]);
    res.json({id,email,displayName,timezone,isTrainer:true});
  });
  router.patch('/me', requireAuth, requireCsrf, async (req, res) => {
    const input = profileSchema.strict().parse(req.body);
    const { rows } = await pool.query(`UPDATE users SET display_name=$1,timezone=$2 WHERE id=$3 RETURNING ${userColumns}`, [input.displayName,input.timezone,res.locals.auth.id]); res.json(rows[0]);
  });
  return { router, requireAuth, requireCsrf };
}
