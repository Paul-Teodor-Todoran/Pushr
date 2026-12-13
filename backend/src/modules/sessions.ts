import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { HttpError, pagination, uuid, ordered, period } from '../http.js';
import { transaction } from '../database/db.js';
import { paths, scoped } from './associations.js';
import { lockDay, lockEntry } from './calendar.js';
type Queryable = pg.Pool | pg.PoolClient;
async function detail(db: Queryable, id: string, userId: string) {
  const session = (await db.query('SELECT id,program_day_id AS "programDayId",calendar_entry_id AS "calendarEntryId",name_snapshot AS name,status,started_at AS "startedAt",completed_at AS "completedAt" FROM workout_sessions WHERE id=$1 AND user_id=$2', [id,userId])).rows[0];
  if (!session) throw new HttpError(404,'NOT_FOUND','Sesiunea nu a fost găsită.');
  const exercises = (await db.query(`SELECT e.id,e.exercise_id AS "exerciseId",e.exercise_name_snapshot AS name,c.exercise_db_id AS "exerciseDbId",
    e.target_sets AS "targetSets",e.target_reps AS "targetReps",
    coalesce(json_agg(json_build_object('id',p.id,'setNumber',p.set_number,'weightKg',p.weight_kg::text,'reps',p.reps)
      ORDER BY p.set_number) FILTER (WHERE p.id IS NOT NULL),'[]') AS sets
    FROM session_exercises e JOIN exercises c ON c.id=e.exercise_id LEFT JOIN performed_sets p ON p.session_exercise_id=e.id
    WHERE e.session_id=$1 GROUP BY e.id,c.exercise_db_id ORDER BY e.position`,[id])).rows;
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
    const input = z.union([
      z.object({exerciseId:uuid}).strict(),z.object({programDayId:uuid}).strict(),z.object({calendarEntryId:uuid}).strict()
    ]).parse(req.body);
    const owner = {...res.locals.auth,associationId:null};
    const result = await transaction(pool, async db => {
      if ('exerciseId' in input) {
        const exercise = (await db.query('SELECT id,name FROM exercises WHERE id=$1 AND (user_id IS NULL OR user_id=$2)',[input.exerciseId,owner.id])).rows[0];
        if (!exercise) throw new HttpError(404,'NOT_FOUND','Exercițiul nu a fost găsit.');
        const {rows} = await db.query('INSERT INTO workout_sessions(user_id,name_snapshot) VALUES($1,$2) RETURNING id',[owner.id,exercise.name]);
        await db.query('INSERT INTO session_exercises(session_id,exercise_id,exercise_name_snapshot,position) VALUES($1,$2,$3,1)',[rows[0].id,exercise.id,exercise.name]);
        return {status:201,session:await detail(db,rows[0].id,owner.id)};
      }
      const entryId = 'calendarEntryId' in input ? input.calendarEntryId : null;
      const source = 'programDayId' in input ? {dayId:input.programDayId,sessionId:null} : await lockEntry(db,input.calendarEntryId,owner);
      if (source.sessionId) return {status:200,session:await detail(db,source.sessionId,owner.id)};
      const day = await lockDay(db,source.dayId,owner);
      if (!entryId) {
        const existing = (await db.query(`SELECT id FROM workout_sessions WHERE program_day_id=$1
          AND calendar_entry_id IS NULL AND status='in_progress' FOR UPDATE`,[day.id])).rows[0];
        if (existing) return {status:200,session:await detail(db,existing.id,owner.id)};
      }
      const {rows} = await db.query(`INSERT INTO workout_sessions(user_id,name_snapshot,program_day_id,calendar_entry_id)
        VALUES($1,$2,$3,$4) RETURNING id`,[owner.id,day.name,day.id,entryId]);
      await db.query(`INSERT INTO session_exercises(session_id,exercise_id,exercise_name_snapshot,position,target_sets,target_reps)
        SELECT $1,e.id,e.name,x.position,x.target_sets,x.target_reps FROM planned_exercises x
        JOIN exercises e ON e.id=x.exercise_id WHERE x.program_day_id=$2`,[rows[0].id,day.id]);
      return {status:201,session:await detail(db,rows[0].id,owner.id)};
    });
    res.status(result.status).json(result.session);
  });
  router.get(paths('/sessions'),scoped(pool,async (db,owner,req) => {
    const input = pagination.extend({...period,status:z.enum(['in_progress','completed']).optional()}).strict().parse(req.query);
    ordered(input);
    const args = [owner.id,input.status,input.from,input.to,owner.timezone];
    const where = `WHERE user_id=$1 AND ($2::text IS NULL OR status=$2)
      AND ($3::date IS NULL OR coalesce(completed_at,started_at)>=($3::date::timestamp AT TIME ZONE $5))
      AND ($4::date IS NULL OR coalesce(completed_at,started_at)<(($4::date+1)::timestamp AT TIME ZONE $5))`;
    const total = (await db.query(`SELECT count(*)::int AS total FROM workout_sessions ${where}`,args)).rows[0].total;
    const {rows} = await db.query(`SELECT w.id,w.name_snapshot AS name,w.status,w.started_at AS "startedAt",w.completed_at AS "completedAt",
      count(DISTINCT e.id)::int AS "exerciseCount",coalesce(sum(p.weight_kg*p.reps),0)::numeric(20,2)::text AS volume
      FROM (SELECT * FROM workout_sessions ${where} ORDER BY coalesce(completed_at,started_at) DESC,id LIMIT $6 OFFSET $7) w
      JOIN session_exercises e ON e.session_id=w.id LEFT JOIN performed_sets p ON p.session_exercise_id=e.id
      GROUP BY w.id,w.name_snapshot,w.status,w.started_at,w.completed_at ORDER BY coalesce(w.completed_at,w.started_at) DESC,w.id`,
      [...args,input.pageSize,(input.page-1)*input.pageSize]);
    return {items:rows,total,page:input.page,pageSize:input.pageSize};
  }));
  router.get(paths('/sessions/:id'),scoped(pool,async (db,owner,req) => {
    const session = await detail(db,uuid.parse(req.params.id),owner.id);
    return owner.associationId ? {...session,newRecords:[]} : session;
  }));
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
      // Serialize the threshold check for parallel completions of unrelated exercises.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[res.locals.auth.id]);
      await client.query(`INSERT INTO achievements(user_id,code)
        SELECT $1::uuid,'three_days' WHERE NOT EXISTS (SELECT 1 FROM achievements WHERE user_id=$1 AND code='three_days')
        AND (SELECT count(DISTINCT (completed_at AT TIME ZONE $2)::date) FROM workout_sessions
          WHERE user_id=$1 AND status='completed')>=3 ON CONFLICT DO NOTHING`,[res.locals.auth.id,res.locals.auth.timezone]);
      return detail(client,id,res.locals.auth.id);
    }); res.json(result);
  });
  return router;
}
