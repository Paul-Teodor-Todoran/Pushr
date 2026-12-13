import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createPool } from '../src/database/db.js';
import { migrate } from '../src/database/migrate.js';
import { seed } from '../src/database/seed.js';
import { hashPassword } from '../src/modules/auth.js';

const port = Number(process.env.LOAD_PG_PORT ?? 15442);
const pg = new EmbeddedPostgres({
  databaseDir:await mkdtemp(resolve(tmpdir(),'pushr-load-')), port, user:'postgres', password:'load_fixture',
  persistent:false, initdbFlags:['--encoding=UTF8','--locale=C'], postgresFlags:['-h','127.0.0.1'], onLog:()=>{}
});
const pool = createPool(`postgres://postgres:load_fixture@127.0.0.1:${port}/postgres`);
const origin = 'http://localhost:5173';
const password = 'Synthetic-password-123';
const timings = new Map<string,number[]>();
async function measure(label:string, send:()=>PromiseLike<unknown>) {
  const start = performance.now();
  await send();
  const values = timings.get(label) ?? [];
  values.push(performance.now()-start);
  timings.set(label,values);
}

await pg.initialise();
await pg.start();
try {
  await migrate(pool);
  await seed(pool);
  const app = await createApp(pool,{DATABASE_URL:'',JWT_SECRET:'temporary-secret-only-for-the-load-test',APP_ORIGIN:origin,PORT:3001,NODE_ENV:'test'});
  const api = request(app);
  const exerciseId = (await pool.query("SELECT id FROM exercises WHERE name='Bench Press'")).rows[0].id;
  const {rows} = await pool.query(`INSERT INTO users(email,display_name,password_hash)
    SELECT 'load-'||i||'@example.com','User '||i,$1 FROM generate_series(1,20) i RETURNING email`,[await hashPassword(password)]);
  await pool.query(`WITH history AS (
      INSERT INTO workout_sessions(user_id,name_snapshot,status,started_at,completed_at)
      SELECT id,'Bench Press','completed',now()-n*interval '1 day'-interval '30 minutes',now()-n*interval '1 day'
      FROM users CROSS JOIN generate_series(1,500) n RETURNING id
    ), slots AS (
      INSERT INTO session_exercises(session_id,exercise_id,exercise_name_snapshot,position)
      SELECT id,$1,'Bench Press',1 FROM history RETURNING id
    ) INSERT INTO performed_sets(session_exercise_id,set_number,weight_kg,reps) SELECT id,1,60,8 FROM slots`,[exerciseId]);
  await pool.query('ANALYZE');
  const users = [];
  for (const {email} of rows) {
    const login = await api.post('/api/v1/auth/login').set('Origin',origin).send({email,password}).expect(200);
    users.push({Cookie:login.headers['set-cookie'][0].split(';')[0],Origin:origin,'X-CSRF-Token':login.body.csrfToken});
  }
  for (let round=0;round<5;round++) {
    for (const path of ['sessions?status=completed','stats/summary','stats/progress?exerciseId='+exerciseId]) {
      await Promise.all(users.map(headers=>measure(path.split('?')[0],()=>api.get('/api/v1/'+path).set(headers).expect(200))));
    }
    const sessions = await Promise.all(users.map(async headers=>{
      const {body} = await api.post('/api/v1/sessions').set(headers).send({exerciseId}).expect(201);
      const url = '/api/v1/sessions/'+body.id;
      await api.put(url+'/exercises/'+body.exercises[0].id+'/sets/1').set(headers).send({weightKg:'65',reps:8}).expect(200);
      return {url,headers};
    }));
    await Promise.all(sessions.map(({url,headers})=>measure('complete',()=>api.post(url+'/complete').set(headers).expect(200))));
  }
  for (const [label,values] of timings) {
    const limit = label==='complete' ? 1000 : 500;
    const p95 = values.sort((a,b)=>a-b)[Math.ceil(values.length*0.95)-1];
    console.log(`${label}  n=${values.length}  p95=${p95.toFixed(1)} ms  target <${limit} ms`);
    if (p95>=limit) process.exitCode = 1;
  }
} finally {
  await pool.end();
  await pg.stop();
}
