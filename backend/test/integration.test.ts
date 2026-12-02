import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { createPool } from '../src/database/db.js';
import { migrate } from '../src/database/migrate.js';
import { seed } from '../src/database/seed.js';
const origin = 'http://localhost:5173';
const password = 'Test-only-password-123';
const testPort = Number(process.env.TEST_PG_PORT ?? 15439);
const pool = createPool(`postgres://postgres:test_password@127.0.0.1:${testPort}/postgres`);
let postgres: EmbeddedPostgres; let started = false; let app: Express;
before(async () => {
  const directory = await mkdtemp(resolve(tmpdir(),'pushr-test-'));
  postgres = new EmbeddedPostgres({ databaseDir: directory, user: 'postgres', password: 'test_password', port: testPort, persistent: false, initdbFlags: ['--encoding=UTF8','--locale=C'], postgresFlags: ['-h','127.0.0.1'], onLog: () => {}, onError: message => console.error(String(message).trim()) });
  await postgres.initialise(); await postgres.start(); started = true;
  await migrate(pool); await migrate(pool); await seed(pool); await seed(pool);
});
beforeEach(async () => { app = await createApp(pool,{DATABASE_URL: '',JWT_SECRET: 'test-secret-with-more-than-thirty-two-characters',APP_ORIGIN: origin,PORT: 3001,NODE_ENV: 'test'}); });
after(async () => { await pool.end(); if (started) await postgres.stop(); });
async function account() {
  const email = `test-${randomUUID()}@example.com`;
  await request(app).post('/api/v1/auth/register').set('Origin',origin).send({email,password,displayName: 'Alex'}).expect(201);
  const response = await request(app).post('/api/v1/auth/login').set('Origin',origin).send({email,password}).expect(200);
  const cookie = (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  return {email,cookie,csrf: response.body.csrfToken,user: response.body.user};
}
function write(method: 'post'|'put'|'patch'|'delete',path: string, auth: {cookie: string;csrf: string}) { return request(app)[method](`/api/v1${path}`).set('Origin',origin).set('Cookie',auth.cookie).set('X-CSRF-Token',auth.csrf); }
async function exercise(cookie: string,name = 'Bench Press') { return (await request(app).get(`/api/v1/exercises?search=${encodeURIComponent(name)}`).set('Cookie',cookie).expect(200)).body.items[0]; }
async function session(auth: Awaited<ReturnType<typeof account>>,exerciseId: string,sets: [string,number][]) {
  const result = await write('post','/sessions',auth).send({exerciseId}).expect(201); const id = result.body.id; const sx = result.body.exercises[0].id;
  for (const [index,[weightKg,reps]] of sets.entries()) await write('put',`/sessions/${id}/exercises/${sx}/sets/${index+1}`,auth).send({weightKg,reps}).expect(200);
  return {id,sx};
}
test('migration and seed are repeatable; catalog contains 34 unique exercises', async () => {
  const count = await pool.query('SELECT count(*)::int AS count FROM exercises'); assert.equal(count.rows[0].count,34);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM schema_migrations')).rows[0].count,1);
});
test('registration validation, duplicate email, login, profile, CSRF, revocation', async () => {
  await request(app).get('/api/v1/me').expect(401);
  await request(app).post('/api/v1/auth/register').set('Origin',origin).send({email: 'bad',password: 'short',displayName: ''}).expect(422);
  const auth = await account();
  const duplicate = await request(app).post('/api/v1/auth/register').set('Origin',origin).send({email: auth.email.toUpperCase(),password,displayName: 'Another'}).expect(409); assert.ok(!JSON.stringify(duplicate.body).includes('password_hash'));
  await request(app).post('/api/v1/auth/login').set('Origin',origin).send({email: auth.email,password: 'wrong-password'}).expect(401);
  const cookies = await request(app).get('/api/v1/auth/csrf').set('Cookie',auth.cookie).expect(200); assert.equal(cookies.body.csrfToken,auth.csrf);
  await request(app).patch('/api/v1/me').set('Origin',origin).set('Cookie',auth.cookie).send({displayName: 'No CSRF',timezone: 'UTC'}).expect(403);
  await write('patch','/me',auth).send({displayName: 'Alex Fitness',timezone: 'Invalid/Timezone'}).expect(422);
  await write('patch','/me',auth).send({displayName: 'Alex Fitness',timezone: 'Europe/Bucharest'}).expect(200);
  const me = await request(app).get('/api/v1/me').set('Cookie',auth.cookie).expect(200); assert.equal(me.body.displayName,'Alex Fitness'); assert.equal(me.body.timezone,'Europe/Bucharest'); assert.ok(!('password_hash' in me.body));
  const stored = await pool.query('SELECT password_hash FROM users WHERE id=$1',[auth.user.id]); assert.match(stored.rows[0].password_hash,/^scrypt\$/); assert.ok(!stored.rows[0].password_hash.includes(password));
  await write('post','/auth/logout',auth).expect(204); await request(app).get('/api/v1/me').set('Cookie',auth.cookie).expect(401);
  const login = await request(app).post('/api/v1/auth/login').set('Origin',origin).send({email: auth.email,password}).expect(200); assert.equal(login.body.user.displayName,'Alex Fitness');
  assert.match(login.headers['set-cookie'][0],/HttpOnly/); assert.match(login.headers['set-cookie'][0],/SameSite=Lax/);
});
test('catalog filters combine, paginate, validate and produce an empty state', async () => {
  const auth = await account(); const item = await exercise(auth.cookie);
  const result = await request(app).get(`/api/v1/exercises?muscleGroupId=${item.muscleGroupId}&type=barbell&search=bench&pageSize=1`).set('Cookie',auth.cookie).expect(200);
  assert.equal(result.body.total,1); assert.equal(result.body.items[0].name,'Bench Press');
  const empty = await request(app).get('/api/v1/exercises?search=not-an-exercise').set('Cookie',auth.cookie).expect(200); assert.equal(empty.body.total,0);
  await request(app).get('/api/v1/exercises?page=0').set('Cookie',auth.cookie).expect(422);
  await request(app).get('/api/v1/exercises?type=invalid').set('Cookie',auth.cookie).expect(422);
});
test('end-to-end PR: persisted sets, 1195 volume, strict improvement, immutable history, idempotency', async () => {
  const auth = await account(); const ex = await exercise(auth.cookie);
  const initial = await session(auth,ex.id,[['60',8]]); const first = await write('post',`/sessions/${initial.id}/complete`,auth).expect(200); assert.equal(first.body.newRecords[0].newWeightKg,'60.00');
  const next = await session(auth,ex.id,[['60',8],['65',6],['65',5]]);
  const reload = await request(app).get(`/api/v1/sessions/${next.id}`).set('Cookie',auth.cookie).expect(200); assert.equal(reload.body.exercises[0].sets.length,3); assert.equal(reload.body.volume,'1195.00');
  const complete = await write('post',`/sessions/${next.id}/complete`,auth).expect(200); assert.equal(complete.body.newRecords.length,1); assert.equal(complete.body.newRecords[0].newWeightKg,'65.00');
  const repeat = await write('post',`/sessions/${next.id}/complete`,auth).expect(200); assert.deepEqual(repeat.body,complete.body);
  const record = (await request(app).get('/api/v1/records').set('Cookie',auth.cookie).expect(200)).body[0]; assert.equal(record.bestWeightKg,'65.00'); assert.equal(record.reps,6);
  const equal = await session(auth,ex.id,[['65',4]]); assert.equal((await write('post',`/sessions/${equal.id}/complete`,auth).expect(200)).body.newRecords.length,0);
  await write('put',`/sessions/${next.id}/exercises/${next.sx}/sets/1`,auth).send({weightKg: '100',reps: 1}).expect(409);
  await write('delete',`/sessions/${next.id}/exercises/${next.sx}/sets/1`,auth).expect(409);
  const progress = await request(app).get(`/api/v1/stats/progress?exerciseId=${ex.id}`).set('Cookie',auth.cookie).expect(200); assert.equal(progress.body[0].maxWeightKg,'65.00'); assert.equal(progress.body[0].sessions,3);
});
test('isolation, empty finalization, invalid numbers, set replacement and delete', async () => {
  const a = await account(); const b = await account(); const ex = await exercise(a.cookie); const s = await session(a,ex.id,[]);
  await write('post',`/sessions/${s.id}/complete`,a).expect(422);
  for (const body of [{weightKg: '-1',reps: 1},{weightKg: '1.001',reps: 1},{weightKg: '10',reps: 0},{weightKg: '10',reps: 1.5}]) await write('put',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,a).send(body).expect(422);
  await request(app).get(`/api/v1/sessions/${s.id}`).set('Cookie',b.cookie).expect(404);
  await write('post',`/sessions/${s.id}/complete`,b).expect(404);
  await write('put',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,b).send({weightKg: '5',reps: 1}).expect(404);
  await write('put',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,a).send({weightKg: '0',reps: 8}).expect(200);
  await write('put',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,a).send({weightKg: '0',reps: 10}).expect(200);
  let detail = await request(app).get(`/api/v1/sessions/${s.id}`).set('Cookie',a.cookie).expect(200); assert.equal(detail.body.exercises[0].sets.length,1); assert.equal(detail.body.exercises[0].sets[0].reps,10);
  await write('delete',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,a).expect(204);
  detail = await request(app).get(`/api/v1/sessions/${s.id}`).set('Cookie',a.cookie).expect(200); assert.equal(detail.body.exercises[0].sets.length,0);
  await write('put',`/sessions/${s.id}/exercises/${s.sx}/sets/1`,a).send({weightKg: '0',reps: 1}).expect(200);
  const zero = await write('post',`/sessions/${s.id}/complete`,a).expect(200); assert.equal(zero.body.newRecords[0].newWeightKg,'0.00');
  assert.deepEqual((await request(app).get('/api/v1/records').set('Cookie',b.cookie).expect(200)).body,[]);
});
test('concurrent finalizations maintain a unique maximum and do not duplicate events', async () => {
  const auth = await account(); const ex = await exercise(auth.cookie); const lower = await session(auth,ex.id,[['70',5]]); const higher = await session(auth,ex.id,[['80',3]]);
  await Promise.all([write('post',`/sessions/${lower.id}/complete`,auth).expect(200),write('post',`/sessions/${higher.id}/complete`,auth).expect(200),write('post',`/sessions/${higher.id}/complete`,auth).expect(200)]);
  const records = (await request(app).get('/api/v1/records').set('Cookie',auth.cookie).expect(200)).body; assert.equal(records.length,1); assert.equal(records[0].bestWeightKg,'80.00');
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM pr_events WHERE session_id=$1',[higher.id])).rows[0].count,1);
});
test('a failed PR event rolls back the session and record together', async () => {
  const auth = await account(); const ex = await exercise(auth.cookie); const s = await session(auth,ex.id,[['333',1]]);
  await pool.query(`CREATE FUNCTION test_fail_pr_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.new_weight_kg=333 THEN RAISE EXCEPTION 'injected test failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_fail_event BEFORE INSERT ON pr_events FOR EACH ROW EXECUTE FUNCTION test_fail_pr_event()`);
  try {
    const response = await write('post',`/sessions/${s.id}/complete`,auth).expect(500); assert.equal(response.body.error.code,'INTERNAL_ERROR'); assert.ok(!JSON.stringify(response.body).includes('injected'));
    const status = await request(app).get(`/api/v1/sessions/${s.id}`).set('Cookie',auth.cookie).expect(200); assert.equal(status.body.status,'in_progress'); assert.equal(status.body.exercises[0].sets.length,1);
    assert.deepEqual((await request(app).get('/api/v1/records').set('Cookie',auth.cookie).expect(200)).body,[]);
  } finally { await pool.query('DROP TRIGGER test_fail_event ON pr_events; DROP FUNCTION test_fail_pr_event()'); }
  await write('post',`/sessions/${s.id}/complete`,auth).expect(200);
});
test('tampered JWT and expired database sessions are rejected', async () => {
  const auth = await account();
  await request(app).get('/api/v1/me').set('Cookie',`${auth.cookie}tampered`).expect(401);
  await pool.query("UPDATE auth_sessions SET expires_at=now()-interval '1 minute' WHERE user_id=$1",[auth.user.id]);
  await request(app).get('/api/v1/me').set('Cookie',auth.cookie).expect(401);
});
test('origin protection, malformed JSON, unknown route and login throttling', async () => {
  await request(app).post('/api/v1/auth/login').send({}).expect(403);
  await request(app).post('/api/v1/auth/login').set('Origin','https://other.example').send({}).expect(403);
  await request(app).post('/api/v1/auth/login').set('Origin',origin).set('Content-Type','application/json').send('{').expect(400);
  const auth = await account(); await request(app).get('/api/v1/missing').set('Cookie',auth.cookie).expect(404);
  let status = 0;
  for (let i=0;i<22;i++) { const response = await request(app).post('/api/v1/auth/login').set('Origin',origin).send({}); status = response.status; if (status === 429) break; }
  assert.equal(status,429);
});
