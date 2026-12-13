import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { localDate, ordered, period, uuid } from '../http.js';
export function progressModule(pool: pg.Pool) {
  const router = Router();
  router.get('/achievements',async (_req,res) => {
    const {rows} = await pool.query('SELECT code,earned_at AS "earnedAt" FROM achievements WHERE user_id=$1 ORDER BY earned_at',[res.locals.auth.id]);
    res.json(rows);
  });
  router.get('/records', async (req,res) => {
    const { exerciseId } = z.object({ exerciseId: uuid.optional() }).strict().parse(req.query);
    const { rows } = await pool.query(`SELECT p.id,p.exercise_id AS "exerciseId",e.name,e.exercise_db_id AS "exerciseDbId",p.best_weight_kg AS "bestWeightKg",p.achieved_at AS "achievedAt",s.reps
      FROM personal_records p JOIN exercises e ON e.id=p.exercise_id JOIN performed_sets s ON s.id=p.performed_set_id WHERE p.user_id=$1 AND ($2::uuid IS NULL OR p.exercise_id=$2) ORDER BY p.achieved_at DESC,e.name`, [res.locals.auth.id,exerciseId ?? null]); res.json(rows);
  });
  const filter = z.object({...period,exerciseId:uuid.optional()});
  const selection = `FROM performed_sets p JOIN session_exercises e ON e.id=p.session_exercise_id
    JOIN workout_sessions w ON w.id=e.session_id WHERE w.user_id=$1 AND w.status='completed'
    AND ($2::uuid IS NULL OR e.exercise_id=$2)
    AND ($3::date IS NULL OR w.completed_at>=($3::date::timestamp AT TIME ZONE $5))
    AND ($4::date IS NULL OR w.completed_at<(($4::date+1)::timestamp AT TIME ZONE $5))`;
  const totals = `count(DISTINCT w.id)::int AS sessions,coalesce(sum(p.weight_kg*p.reps),0)::numeric(20,2)::text AS volume`;
  const queries = {
    summary: `SELECT ${totals},CASE WHEN $2::uuid IS NOT NULL THEN max(p.weight_kg)::text END AS "maxWeightKg",
      (SELECT count(*)::int FROM personal_records WHERE user_id=$1) AS records ${selection}`,
    progress: `SELECT (w.completed_at AT TIME ZONE $5)::date::text AS day,max(p.weight_kg)::text AS "maxWeightKg",
      ${totals} ${selection} GROUP BY day ORDER BY day`,
    frequency: `SELECT date_trunc('week',w.completed_at AT TIME ZONE $5)::date::text AS week,
      count(DISTINCT w.id)::int AS sessions ${selection} GROUP BY week ORDER BY week`
  };
  for (const kind of ['summary','progress','frequency'] as const) {
    const schema = kind === 'progress' ? filter.extend({exerciseId:uuid}) :
      kind === 'frequency' ? filter.extend({from:localDate,to:localDate}) : filter;
    router.get('/stats/'+kind,async (req,res) => {
      const input = schema.strict().parse(req.query);
      ordered(input);
      const {rows} = await pool.query(queries[kind],[res.locals.auth.id,input.exerciseId,input.from,input.to,res.locals.auth.timezone]);
      res.json(kind === 'summary' ? rows[0] : rows);
    });
  }
  return router;
}
