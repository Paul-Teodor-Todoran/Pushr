import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { HttpError, pagination, uuid } from '../http.js';
import { transaction } from '../database/db.js';
type Queryable = pg.Pool | pg.PoolClient;
async function detail(db: Queryable, id: string, userId: string) {
  const session = (await db.query('SELECT id,name_snapshot AS name,status,started_at AS "startedAt",completed_at AS "completedAt" FROM workout_sessions WHERE id=$1 AND user_id=$2', [id,userId])).rows[0];
  if (!session) throw new HttpError(404,'NOT_FOUND','Sesiunea nu a fost găsită.');
  const exercises = (await db.query('SELECT id,exercise_id AS "exerciseId",exercise_name_snapshot AS name FROM session_exercises WHERE session_id=$1 ORDER BY position', [id])).rows;
  for (const exercise of exercises) exercise.sets = (await db.query('SELECT id,set_number AS "setNumber",weight_kg AS "weightKg",reps FROM performed_sets WHERE session_exercise_id=$1 ORDER BY set_number', [exercise.id])).rows;
  const newRecords = (await db.query('SELECT p.id,e.name,p.previous_weight_kg AS "previousWeightKg",p.new_weight_kg AS "newWeightKg" FROM pr_events p JOIN exercises e ON e.id=p.exercise_id WHERE p.session_id=$1 ORDER BY e.name', [id])).rows;
  const volume = (await db.query('SELECT coalesce(sum(p.weight_kg*p.reps),0)::numeric(20,2)::text AS volume FROM performed_sets p JOIN session_exercises e ON e.id=p.session_exercise_id WHERE e.session_id=$1', [id])).rows[0].volume;
  return { ...session, exercises, newRecords, volume };
}
async function lockSession(client: pg.PoolClient, id: string, userId: string) {
  const row = (await client.query('SELECT * FROM workout_sessions WHERE id=$1 AND user_id=$2 FOR UPDATE', [id,userId])).rows[0];
  if (!row) throw new HttpError(404,'NOT_FOUND','Sesiunea nu a fost găsită.');
  return row;
}
export function sessionsModule(pool: pg.Pool) {
  const router = Router();
  router.post('/sessions', async (req,res) => {
    const input = z.object({ exerciseId: uuid }).strict().parse(req.body);
    const result = await transaction(pool, async client => {
      const exercise = (await client.query('SELECT id,name FROM exercises WHERE id=$1', [input.exerciseId])).rows[0];
      if (!exercise) throw new HttpError(404,'NOT_FOUND','Exercițiul nu a fost găsit.');
      const session = (await client.query('INSERT INTO workout_sessions(user_id,name_snapshot) VALUES($1,$2) RETURNING id', [res.locals.auth.id,exercise.name])).rows[0];
      await client.query('INSERT INTO session_exercises(session_id,exercise_id,exercise_name_snapshot,position) VALUES($1,$2,$3,1)', [session.id,exercise.id,exercise.name]);
      return detail(client,session.id,res.locals.auth.id);
    });
    res.status(201).json(result);
  });
  router.get('/sessions', async (req,res) => {
    const input = pagination.extend({ status: z.enum(['in_progress','completed']).optional() }).strict().parse(req.query);
    const args = [res.locals.auth.id,input.status ?? null];
    const where = 'WHERE user_id=$1 AND ($2::text IS NULL OR status=$2)';
    const total = Number((await pool.query(`SELECT count(*) FROM workout_sessions ${where}`,args)).rows[0].count);
    const { rows } = await pool.query(`SELECT id,name_snapshot AS name,status,started_at AS "startedAt",completed_at AS "completedAt" FROM workout_sessions ${where} ORDER BY started_at DESC,id LIMIT $3 OFFSET $4`, [...args,input.pageSize,(input.page-1)*input.pageSize]);
    res.json({ items: rows, total, page: input.page, pageSize: input.pageSize });
  });
  router.get('/sessions/:id', async (req,res) => res.json(await detail(pool,uuid.parse(req.params.id),res.locals.auth.id)));
  const setPath = z.object({ id: uuid, exerciseId: uuid, setNumber: z.coerce.number().int().min(1).max(100) });
  router.put('/sessions/:id/exercises/:exerciseId/sets/:setNumber', async (req,res) => {
    const path = setPath.parse(req.params);
    const input = z.object({ weightKg: z.string().regex(/^(0|[1-9]\d{0,3})(\.\d{1,2})?$/, 'Greutatea trebuie să fie între 0 și 9999,99 kg, cu maximum două zecimale.'), reps: z.number().int().min(1).max(1000) }).strict().parse(req.body);
    const result = await transaction(pool, async client => {
      const session = await lockSession(client,path.id,res.locals.auth.id);
      if (session.status === 'completed') throw new HttpError(409,'SESSION_COMPLETED','Sesiunile finalizate nu pot fi modificate.');
      if (!(await client.query('SELECT 1 FROM session_exercises WHERE id=$1 AND session_id=$2', [path.exerciseId,path.id])).rowCount) throw new HttpError(404,'NOT_FOUND','Exercițiul sesiunii nu a fost găsit.');
      await client.query('INSERT INTO performed_sets(session_exercise_id,set_number,weight_kg,reps) VALUES($1,$2,$3,$4) ON CONFLICT(session_exercise_id,set_number) DO UPDATE SET weight_kg=EXCLUDED.weight_kg,reps=EXCLUDED.reps', [path.exerciseId,path.setNumber,input.weightKg,input.reps]);
      return detail(client,path.id,res.locals.auth.id);
    }); res.json(result);
  });
  router.delete('/sessions/:id/exercises/:exerciseId/sets/:setNumber', async (req,res) => {
    const path = setPath.parse(req.params);
    await transaction(pool, async client => {
      const session = await lockSession(client,path.id,res.locals.auth.id);
      if (session.status === 'completed') throw new HttpError(409,'SESSION_COMPLETED','Sesiunile finalizate nu pot fi modificate.');
      const owned = await client.query('SELECT 1 FROM session_exercises WHERE id=$1 AND session_id=$2', [path.exerciseId,path.id]);
      if (!owned.rowCount) throw new HttpError(404,'NOT_FOUND','Exercițiul sesiunii nu a fost găsit.');
      await client.query('DELETE FROM performed_sets WHERE session_exercise_id=$1 AND set_number=$2', [path.exerciseId,path.setNumber]);
    }); res.status(204).end();
  });
  router.post('/sessions/:id/complete', async (req,res) => {
    const id = uuid.parse(req.params.id);
    const result = await transaction(pool, async client => {
      const session = await lockSession(client,id,res.locals.auth.id);
      if (session.status === 'completed') return detail(client,id,res.locals.auth.id);
      const best = (await client.query(`SELECT DISTINCT ON (e.exercise_id) e.exercise_id,p.id,p.weight_kg FROM session_exercises e JOIN performed_sets p ON p.session_exercise_id=e.id WHERE e.session_id=$1 ORDER BY e.exercise_id,p.weight_kg DESC,e.position,p.set_number`, [id])).rows;
      if (!best.length) throw new HttpError(422,'EMPTY_SESSION','Salvează cel puțin o serie înainte de finalizare.');
      // Stable exercise ordering also prevents lock-order deadlocks if sessions grow to multiple exercises.
      for (const set of best) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [res.locals.auth.id,set.exercise_id]);
        const old = (await client.query('SELECT best_weight_kg FROM personal_records WHERE user_id=$1 AND exercise_id=$2', [res.locals.auth.id,set.exercise_id])).rows[0];
        const changed = await client.query(`INSERT INTO personal_records(user_id,exercise_id,best_weight_kg,performed_set_id,achieved_at) VALUES($1,$2,$3,$4,now())
          ON CONFLICT(user_id,exercise_id) DO UPDATE SET best_weight_kg=EXCLUDED.best_weight_kg,performed_set_id=EXCLUDED.performed_set_id,achieved_at=EXCLUDED.achieved_at WHERE EXCLUDED.best_weight_kg>personal_records.best_weight_kg RETURNING id`, [res.locals.auth.id,set.exercise_id,set.weight_kg,set.id]);
        if (changed.rowCount) await client.query('INSERT INTO pr_events(session_id,exercise_id,performed_set_id,previous_weight_kg,new_weight_kg,achieved_at) VALUES($1,$2,$3,$4,$5,now())', [id,set.exercise_id,set.id,old?.best_weight_kg ?? null,set.weight_kg]);
      }
      await client.query("UPDATE workout_sessions SET status='completed',completed_at=now() WHERE id=$1", [id]);
      return detail(client,id,res.locals.auth.id);
    }); res.json(result);
  });
  return router;
}
