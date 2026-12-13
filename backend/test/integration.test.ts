import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import express from 'express';
import { exerciseDbModule } from '../src/modules/exercise-db.js';
import { errorHandler } from '../src/http.js';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { createPool } from '../src/database/db.js';
import { migrate } from '../src/database/migrate.js';
import { seed } from '../src/database/seed.js';
import { guides, photoUrl } from '../../frontend/src/guides.js';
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
  const {rows} = await pool.query('SELECT name FROM exercises');
  assert.equal(rows.length,34);
  assert.deepEqual(new Set(rows.map(x=>x.name)),new Set(guides.keys()));
  for (const {ref,photo,description} of guides.values()) {
    assert.match(ref,/^[A-Za-z0-9_-]{1,48}$/);
    assert.ok(description.trim());
    for (const index of [0,1] as const) {
      const url = new URL(photoUrl(photo,index));
      assert.equal(url.origin,'https://raw.githubusercontent.com');
      assert.match(url.pathname,/^\/yuhonas\/free-exercise-db\/[a-f0-9]{40}\/exercises\/[\w-]+\/[01]\.jpg$/);
      assert.ok(url.pathname.endsWith('/'+photo+'/'+index+'.jpg'));
    }
  }
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM schema_migrations')).rows[0].count,4);
});
test('upgrading a quick workout preserves the set and PR without retroactive targets',async () => {
  await pool.query('CREATE DATABASE pushr_upgrade');
  const old = createPool(`postgres://postgres:test_password@127.0.0.1:${testPort}/pushr_upgrade`);
  try {
    await old.query(await readFile(new URL('../migrations/001_initial.sql',import.meta.url),'utf8'));
    await old.query(`CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO schema_migrations(name) VALUES('001_initial.sql');
      INSERT INTO users(email,display_name,password_hash) VALUES('upgrade@example.com','Alex','fixture');
      INSERT INTO muscle_groups(name) VALUES('Piept');
      INSERT INTO exercises(name,muscle_group_id,type) SELECT 'Bench Press',id,'barbell' FROM muscle_groups;
      INSERT INTO workout_sessions(user_id,name_snapshot,status,completed_at) SELECT id,'Bench Press','completed',now() FROM users;
      INSERT INTO session_exercises(session_id,exercise_id,exercise_name_snapshot,position)
        SELECT w.id,e.id,e.name,1 FROM workout_sessions w CROSS JOIN exercises e;
      INSERT INTO performed_sets(session_exercise_id,set_number,weight_kg,reps) SELECT id,1,65,6 FROM session_exercises;
      INSERT INTO personal_records(user_id,exercise_id,best_weight_kg,performed_set_id,achieved_at)
        SELECT u.id,e.id,p.weight_kg,p.id,now() FROM users u CROSS JOIN exercises e CROSS JOIN performed_sets p`);
    const records = (await old.query('SELECT * FROM personal_records')).rows;
    await migrate(old); await migrate(old);
    assert.deepEqual((await old.query('SELECT * FROM personal_records')).rows,records);
    const {rows} = await old.query(`SELECT w.program_day_id,w.calendar_entry_id,e.target_sets,e.target_reps,p.reps
      FROM workout_sessions w JOIN session_exercises e ON e.session_id=w.id JOIN performed_sets p ON p.session_exercise_id=e.id`);
    assert.deepEqual(rows,[{program_day_id:null,calendar_entry_id:null,target_sets:null,target_reps:null,reps:6}]);
  } finally { await old.end(); }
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

type Account = Awaited<ReturnType<typeof account>>;
const get = (auth: Account,path: string) => request(app).get('/api/v1'+path).set('Cookie',auth.cookie);
async function plan(auth: Account) {
  const exercises = await Promise.all(['Bench Press','Incline Dumbbell Press'].map(async (name,i) => ({
    exerciseId:(await exercise(auth.cookie,name)).id,targetSets:3,targetReps:8+2*i
  })));
  return {name:'Push/Pull/Legs',days:[{name:'Push',weekday:1,exercises}]};
}
test('ordered programs, atomic edits, stable IDs, concurrent starts, snapshots and multiple PRs', async () => {
  const a = await account(), b = await account(), input = await plan(a);
  const created = (await write('post','/programs',a).send(input).expect(201)).body;
  const path = '/programs/'+created.id, programDayId = created.days[0].id;
  await get(b,path).expect(404);
  await write('put',path,b).send(input).expect(404);
  await write('post','/sessions',b).send({programDayId}).expect(404);
  const starts = await Promise.all([1,2].map(() => write('post','/sessions',a).send({programDayId})));
  assert.deepEqual(starts.map(s => s.status).sort(),[200,201]);
  const {id,exercises} = starts[0].body;
  assert.equal(id,starts[1].body.id);
  const edit = {name:'Updated',days:[{...input.days[0],id:programDayId,exercises:[...input.days[0].exercises].reverse()}]};
  const updated = (await write('put',path,a).send(edit).expect(200)).body;
  assert.equal(updated.days[0].id,programDayId);
  assert.equal(updated.days[0].exercises[0].targetReps,10);
  edit.days[0].exercises[1] = {...edit.days[0].exercises[1],targetReps:0};
  await write('put',path,a).send(edit).expect(422);
  edit.days[0].exercises[1] = {exerciseId:randomUUID(),targetReps:9,targetSets:2};
  await write('put',path,a).send({...edit,name:'Rollback'}).expect(404);
  assert.deepEqual((await get(a,path)).body,updated);
  const resumed = (await write('post','/sessions',a).send({programDayId}).expect(200)).body;
  assert.equal(resumed.exercises[0].targetReps,8);
  for (const [i,x] of exercises.entries()) await write('put',`/sessions/${id}/exercises/${x.id}/sets/1`,a)
    .send({weightKg:i?'20':'60',reps:x.targetReps}).expect(200);
  const done = (await write('post','/sessions/'+id+'/complete',a).expect(200)).body;
  assert.equal(done.volume,'680.00'); assert.equal(done.newRecords.length,2);
  assert.deepEqual((await write('post','/sessions/'+id+'/complete',a)).body,done);
  assert.equal((await get(a,'/sessions?status=completed').expect(200)).body.items[0].exerciseCount,2);
  assert.equal((await get(a,'/stats/summary')).body.sessions,1);
});
test('local history, distinct weekly frequency and filtered summaries separate the period from the PR',async () => {
  const a = await account(), ex = await exercise(a.cookie);
  await write('patch','/me',a).send({displayName:'Alex',timezone:'Europe/Bucharest'}).expect(200);
  for (const [date,weight,reps] of [['02','60',8],['05','65',6],['07','75',1]] as const) {
    const {id} = await session(a,ex.id,[[weight,reps]]);
    await write('post','/sessions/'+id+'/complete',a).expect(200);
    await pool.query('UPDATE workout_sessions SET completed_at=$1 WHERE id=$2',[`2026-11-${date}T22:00Z`,id]);
  }
  const range = 'from=2026-11-01&to=2026-11-07', filter = '?exerciseId='+ex.id+'&'+range;
  assert.deepEqual((await get(a,'/stats/summary'+filter).expect(200)).body,{sessions:2,records:1,volume:'870.00',maxWeightKg:'65.00'});
  assert.deepEqual((await get(a,'/stats/frequency'+filter).expect(200)).body,[{week:'2026-11-02',sessions:2}]);
  assert.equal((await get(a,'/sessions?status=completed&'+range)).body.total,2);
  assert.equal((await get(a,'/stats/progress'+filter)).body[1].day,'2026-11-06');
  await get(a,'/stats/summary?from=2026-11-02&to=2026-11-01').expect(422);
  await get(a,'/sessions?from=2026-02-29').expect(422);
  assert.deepEqual((await get(a,'/stats/progress?exerciseId='+ex.id+'&to=2026-01-01')).body,[]);
});
const november = '/calendar?from=2026-11-01&to=2026-11-30';
test('calendar moves, cancellation, concurrent starts and archival maintain a single entry',async () => {
  const a = await account(), input = await plan(a);
  const p = (await write('post','/programs',a).send(input)).body;
  const schedule = {programDayId:p.days[0].id,scheduledDate:'2026-11-02'};
  const create = async () => (await write('post','/calendar',a).send(schedule).expect(201)).body.id;
  const first = await create(), second = await create();
  await write('delete','/calendar/'+first,a).expect(204);
  await write('post','/sessions',a).send({calendarEntryId:first}).expect(404);
  await write('patch','/calendar/'+second,a).send({scheduledDate:'2026-11-03'}).expect(200);
  await write('put','/programs/'+p.id,a).send(input).expect(409);
  const entries = async () => (await get(a,november).expect(200)).body.entries;
  const planned = await entries();
  assert.equal(planned.length,1); assert.equal(planned[0].date,'2026-11-03'); assert.equal(planned[0].status,'planned');
  const starts = await Promise.all([1,2].map(() => write('post','/sessions',a).send({calendarEntryId:second})));
  assert.deepEqual(starts.map(s => s.status).sort(),[200,201]); assert.equal(starts[0].body.id,starts[1].body.id);
  await write('delete','/calendar/'+second,a).expect(409);
  await write('patch','/calendar/'+second,a).send({scheduledDate:'2026-11-04'}).expect(409);
  await write('put','/programs/'+p.id,a).send(input).expect(200);
  assert.equal((await entries())[0].exercises[0].targetSets,3);
  assert.equal((await get(a,'/stats/summary')).body.sessions,0);
});
test('trainer consent, independent copies, read-only client sessions and immediate revocation', async () => {
  const t = await account(), a = await account(), b = await account();
  const client = '/clients/'+a.user.id, other = '/clients/'+b.user.id;
  const invite = (who:Account) => write('post','/associations',t).send({email:who.email});
  await invite(a).expect(404);
  await request(app).put('/api/v1/me/trainer').set('Origin',origin).set('Cookie',t.cookie).send({}).expect(403);
  await write('put','/me/trainer',t).send({userId:a.user.id}).expect(422);
  for (let i=0;i<2;i++) assert.equal((await write('put','/me/trainer',t).send({}).expect(200)).body.isTrainer,true);
  assert.equal((await get(t,'/me')).body.isTrainer,true);
  assert.equal((await get(a,'/me')).body.isTrainer,false);
  await get(t,client+november).expect(404);
  const link = '/associations/'+(await invite(a).expect(201)).body.id;
  await write('patch','/me',a).send({displayName:'Alex',timezone:'Europe/Bucharest'}).expect(200);
  await invite(a).expect(409);
  await get(t,client+november).expect(404);
  await write('patch',link,t).send({action:'accept'}).expect(404);
  await write('patch',link,a).send({action:'accept'}).expect(200);
  await write('patch','/associations/'+(await invite(b)).body.id,b).send({action:'decline'}).expect(200);
  await get(t,other+'/sessions').expect(404);
  await write('patch','/associations/'+(await invite(b)).body.id,b).send({action:'accept'}).expect(200);
  const input = await plan(t);
  const template = (await write('post','/programs',t).send({...input,isTemplate:true}).expect(201)).body;
  const copy = async (prefix:string) => (await write('post',prefix+'/programs',t).send({templateId:template.id}).expect(201)).body;
  const pa = await copy(client), pb = await copy(other);
  assert.notEqual(pa.days[0].id,pb.days[0].id);
  const edit = {name:'Alex',days:[{...input.days[0],id:pa.days[0].id,exercises:[{...input.days[0].exercises[0],targetReps:12}]}]};
  await write('put',client+'/programs/'+pa.id,t).send(edit).expect(200);
  assert.equal((await get(t,other+'/programs/'+pb.id)).body.days[0].exercises[0].targetReps,8);
  assert.equal((await get(t,'/programs/'+template.id)).body.days[0].exercises[0].targetReps,8);
  const personal = (await write('post','/programs',a).send(input)).body;
  await write('put',client+'/programs/'+personal.id,t).send(input).expect(404);
  const schedule = {programDayId:pa.days[0].id,scheduledDate:'2026-11-05'};
  await write('post',other+'/calendar',t).send(schedule).expect(404);
  const entry = (await write('post',client+'/calendar',t).send(schedule).expect(201)).body;
  const workout = (await write('post','/sessions',a).send({calendarEntryId:entry.id}).expect(201)).body;
  const path = '/sessions/'+workout.id, set = path+'/exercises/'+workout.exercises[0].id+'/sets/1';
  await write('put',set,a).send({weightKg:'60',reps:8}).expect(200);
  await write('put',set,t).send({weightKg:'80',reps:8}).expect(404);
  await write('post',path+'/complete',t).expect(404);
  await get(t,other+path).expect(404);
  assert.equal((await get(t,client+path).expect(200)).body.volume,'480.00');
  await write('post',path+'/complete',a).expect(200);
  assert.equal((await get(t,client+november)).body.entries[0].status,'completed');
  assert.equal((await get(t,'/stats/summary')).body.sessions,0);
  await pool.query("UPDATE workout_sessions SET completed_at='2026-11-05T13:00Z' WHERE id=$1",[workout.id]);
  const quick = await session(a,input.days[0].exercises[0].exerciseId,[['65',6]]);
  await write('post','/sessions/'+quick.id+'/complete',a).expect(200);
  await pool.query("UPDATE workout_sessions SET started_at='2026-11-05T21:55Z',completed_at='2026-11-05T22:05Z' WHERE id=$1",[quick.id]);
  const calendar = (await get(t,client+november)).body;
  assert.equal(calendar.timezone,'Europe/Bucharest');
  assert.equal(calendar.entries.find((x:{sessionId:string})=>x.sessionId===quick.id).date,'2026-11-05');
  assert.equal((await get(a,'/stats/summary?from=2026-11-06&to=2026-11-06')).body.sessions,1);
  await write('patch',link,a).send({action:'end'}).expect(200);
  for (const route of [november,path,'/sessions','/programs']) await get(t,client+route).expect(404);
  await write('put',client+'/programs/'+pa.id,t).send(input).expect(404);
  await get(t,other+november).expect(200); await get(a,'/programs/'+pa.id).expect(200);
  assert.ok((await get(a,november)).body.entries.some((x:{sessionId:string})=>x.sessionId===workout.id));
});
test('personal exercises remain private in searches, quick sessions, plans and trainer templates',async () => {
  const a = await account(), b = await account();
  const item = {name:'My press',type:'barbell',muscleGroupId:(await exercise(a.cookie)).muscleGroupId};
  const exerciseId = (await write('post','/exercises',a).send(item).expect(201)).body.id;
  await write('post','/exercises',a).send(item).expect(409);
  assert.equal((await exercise(a.cookie,item.name)).personal,true);
  assert.equal(await exercise(b.cookie,item.name),undefined);
  assert.equal((await get(b,'/exercises/options')).body.some((x:{id:string})=>x.id===exerciseId),false);
  await write('post','/sessions',b).send({exerciseId}).expect(404);
  const input={name:'Upper',days:[{name:'Press',exercises:[{exerciseId,targetSets:3,targetReps:8}]}]};
  await write('post','/programs',b).send(input).expect(404);
  const program = (await write('post','/programs',a).send(input).expect(201)).body;
  await write('post','/sessions',a).send({programDayId:program.days[0].id}).expect(201);
  const templateId = (await write('post','/programs',a).send({...input,isTemplate:true}).expect(201)).body.id;
  await write('put','/me/trainer',a).send({}).expect(200);
  const link = (await write('post','/associations',a).send({email:b.email}).expect(201)).body.id;
  await write('patch','/associations/'+link,b).send({action:'accept'}).expect(200);
  await write('post','/clients/'+b.user.id+'/programs',a).send({templateId}).expect(422);
  await write('post','/clients/'+b.user.id+'/programs',a).send(input).expect(404);
  await write('post','/exercises',b).send(item).expect(201);
});
test('distinct training days award one achievement even when a session repeats an exercise',async () => {
  const a = await account(), input = await plan(a);
  const ex = input.days[0].exercises[0];
  for (const days of [2,1]) {
    const {id} = await session(a,ex.exerciseId,[['50',5]]);
    await write('post','/sessions/'+id+'/complete',a).expect(200);
    await pool.query("UPDATE workout_sessions SET completed_at=now()-$2*interval '1 day' WHERE id=$1",[id,days]);
  }
  assert.deepEqual((await get(a,'/achievements')).body,[]);
  input.days[0].exercises = [ex,ex];
  const programDayId = (await write('post','/programs',a).send(input)).body.days[0].id;
  const workout = (await write('post','/sessions',a).send({programDayId}).expect(201)).body;
  for (const x of workout.exercises) await write('put','/sessions/'+workout.id+'/exercises/'+x.id+'/sets/1',a).send({weightKg:'60',reps:5}).expect(200);
  for (let i=0;i<2;i++) await write('post','/sessions/'+workout.id+'/complete',a).expect(200);
  const awards = (await get(a,'/achievements').expect(200)).body;
  assert.equal(awards.length,1); assert.equal(awards[0].code,'three_days');
  const summary = (await get(a,'/stats/summary?exerciseId='+ex.exerciseId)).body;
  assert.equal(summary.sessions,3); assert.equal(summary.volume,'1100.00');
});
test('ExerciseDB validates filters, cursor, content and failures without needing internet',async ()=>{
  await request(app).get('/api/v1/exercise-db').expect(401);
  const a = await account();
  await get(a,'/exercise-db?url=example.com').expect(422);
  const sample = {exerciseId:'sample1',name:'Example',gifUrl:'https://static.exercisedb.dev/media/example.gif',
    targetMuscles:['example'],secondaryMuscles:[],bodyParts:['arms'],equipments:['band'],instructions:['Step:1 Example']};
  const calls:string[] = [];
  const router = express();
  router.use(exerciseDbModule(async url=>{
    calls.push(String(url));
    if (String(url).endsWith('/busy')) return new Response(null,{status:429});
    if (String(url).endsWith('/invalid')) return Response.json({data:{...sample,exerciseId:'invalid',gifUrl:'https://example.com/image.gif'}});
    if (String(url).endsWith('/sample1')) return Response.json({data:sample});
    return Response.json({data:[sample],meta:{hasNextPage:true,total:13,nextCursor:'sample2'}});
  }),errorHandler);
  const list = (await request(router).get('/exercise-db?name=arm%20curl&after=abc').expect(200)).body;
  assert.equal(new URL(calls[0]).searchParams.get('name'),'arm curl');
  assert.equal(list.next,'sample2');
  assert.deepEqual((await request(router).get('/exercise-db/sample1').expect(200)).body,sample);
  await request(router).get('/exercise-db/busy').expect(429);
  await request(router).get('/exercise-db/invalid').expect(503);
});
test('a linked guide follows the client copy, calendar, session and PR independently of trainer access',async ()=>{
  const t = await account(), a = await account();
  await write('put','/me/trainer',t).send({}).expect(200);
  const invitation = (await write('post','/associations',t).send({email:a.email}).expect(201)).body;
  await write('patch','/associations/'+invitation.id,a).send({action:'accept'}).expect(200);
  const exerciseDbId='example1';
  const data = {name:'Test exercise',muscleGroupId:(await exercise(t.cookie)).muscleGroupId,type:'other',exerciseDbId};
  await write('post','/exercises',t).send({...data,exerciseDbId:'invalid/path'}).expect(422);
  const source = (await write('post','/exercises',t).send(data).expect(201)).body;
  const personal = (await write('post','/exercises',a).send(data).expect(201)).body;
  await write('post','/exercises',a).send({...data,name:'Duplicate'}).expect(409);
  const input = {name:'Example plan',days:[{name:'Day',exercises:[{exerciseId:source.id,targetSets:2,targetReps:6}]}]};
  const template = (await write('post','/programs',t).send({...input,isTemplate:true}).expect(201)).body;
  const prefix='/clients/'+a.user.id;
  const plan = (await write('post',prefix+'/programs',t).send({templateId:template.id}).expect(201)).body;
  const day = plan.days[0];
  assert.notEqual(day.exercises[0].exerciseId,source.id);
  assert.notEqual(day.exercises[0].exerciseId,personal.id);
  const second = (await write('post',prefix+'/programs',t).send({templateId:template.id}).expect(201)).body;
  assert.equal(second.days[0].exercises[0].exerciseId,day.exercises[0].exerciseId);
  assert.equal(day.exercises[0].exerciseDbId,exerciseDbId);
  const entry = (await write('post',prefix+'/calendar',t).send({programDayId:day.id,scheduledDate:'2026-11-02'}).expect(201)).body;
  assert.equal((await get(a,november).expect(200)).body.entries[0].exercises[0].exerciseDbId,exerciseDbId);
  await write('patch','/associations/'+invitation.id,t).send({action:'end'}).expect(200);
  const active = (await write('post','/sessions',a).send({calendarEntryId:entry.id}).expect(201)).body;
  assert.equal(active.exercises[0].exerciseDbId,exerciseDbId);
  await write('put','/sessions/'+active.id+'/exercises/'+active.exercises[0].id+'/sets/1',a).send({weightKg:'20',reps:6}).expect(200);
  await write('post','/sessions/'+active.id+'/complete',a).expect(200);
  assert.equal((await get(a,'/records')).body[0].exerciseDbId,exerciseDbId);
  await get(t,prefix+'/sessions/'+active.id).expect(404);
});
