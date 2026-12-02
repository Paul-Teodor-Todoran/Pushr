import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { uuid } from '../http.js';
export function progressModule(pool: pg.Pool) {
  const router = Router();
  router.get('/records', async (req,res) => {
    const { exerciseId } = z.object({ exerciseId: uuid.optional() }).strict().parse(req.query);
    const { rows } = await pool.query(`SELECT p.id,p.exercise_id AS "exerciseId",e.name,p.best_weight_kg AS "bestWeightKg",p.achieved_at AS "achievedAt",s.reps
      FROM personal_records p JOIN exercises e ON e.id=p.exercise_id JOIN performed_sets s ON s.id=p.performed_set_id WHERE p.user_id=$1 AND ($2::uuid IS NULL OR p.exercise_id=$2) ORDER BY p.achieved_at DESC,e.name`, [res.locals.auth.id,exerciseId ?? null]); res.json(rows);
  });
  router.get('/stats/summary', async (_req,res) => {
    const { rows } = await pool.query(`SELECT (SELECT count(*)::int FROM workout_sessions WHERE user_id=$1 AND status='completed') AS sessions,
      (SELECT count(*)::int FROM personal_records WHERE user_id=$1) AS records,
      (SELECT coalesce(sum(p.weight_kg*p.reps),0)::numeric(20,2)::text FROM performed_sets p JOIN session_exercises e ON e.id=p.session_exercise_id JOIN workout_sessions w ON w.id=e.session_id WHERE w.user_id=$1 AND w.status='completed') AS volume`, [res.locals.auth.id]); res.json(rows[0]);
  });
  router.get('/stats/progress', async (req,res) => {
    const { exerciseId } = z.object({ exerciseId: uuid }).strict().parse(req.query);
    const { rows } = await pool.query(`SELECT to_char(w.completed_at AT TIME ZONE $3,'YYYY-MM-DD') AS day,max(p.weight_kg)::text AS "maxWeightKg",sum(p.weight_kg*p.reps)::numeric(20,2)::text AS volume,count(DISTINCT w.id)::int AS sessions
      FROM performed_sets p JOIN session_exercises e ON e.id=p.session_exercise_id JOIN workout_sessions w ON w.id=e.session_id
      WHERE w.user_id=$1 AND e.exercise_id=$2 AND w.status='completed' GROUP BY day ORDER BY day`, [res.locals.auth.id,exerciseId,res.locals.auth.timezone]); res.json(rows);
  });
  return router;
}
