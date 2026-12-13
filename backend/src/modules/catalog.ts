import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { exerciseRef } from './exercise-db.js';
import { HttpError, pagination, uuid } from '../http.js';
const equipment = z.enum(['barbell','dumbbell','machine','cable','bodyweight','other']);
export function catalogModule(pool: pg.Pool) {
  const router = Router();
  router.get('/muscle-groups', async (_req, res) => res.json((await pool.query('SELECT id,name FROM muscle_groups ORDER BY name')).rows));
  router.post('/exercises',async (req,res) => {
    const input = z.object({name:z.string().trim().min(1).max(120),muscleGroupId:uuid,type:equipment,exerciseDbId:exerciseRef.optional()}).strict().parse(req.body);
    const {rows} = await pool.query(`INSERT INTO exercises(user_id,name,muscle_group_id,type,exercise_db_id)
      SELECT $1::uuid,$2::text,g.id,$4::text,$5 FROM muscle_groups g WHERE g.id=$3
      AND NOT EXISTS (SELECT 1 FROM exercises WHERE user_id IS NULL AND lower(name)=lower($2::text))
      ON CONFLICT DO NOTHING RETURNING id,name,muscle_group_id AS "muscleGroupId",type,exercise_db_id AS "exerciseDbId"`,
      [res.locals.auth.id,input.name,input.muscleGroupId,input.type,input.exerciseDbId]);
    if (!rows.length) {
      if (!(await pool.query('SELECT 1 FROM muscle_groups WHERE id=$1',[input.muscleGroupId])).rowCount)
        throw new HttpError(422,'INVALID_GROUP','Alege o grupă musculară validă.');
      throw new HttpError(409,'DUPLICATE','Numele sau demonstrația există deja în biblioteca ta.');
    }
    res.status(201).json(rows[0]);
  });
  router.get('/exercises/options',async (_req,res) => {
    const {rows} = await pool.query('SELECT id,name,type,exercise_db_id AS "exerciseDbId" FROM exercises WHERE user_id IS NULL OR user_id=$1 ORDER BY name,id',[res.locals.auth.id]);
    res.json(rows);
  });
  router.get('/exercises', async (req, res) => {
    const input = pagination.extend({ muscleGroupId: uuid.optional(), type: equipment.optional(), assignable:z.literal('true').optional(), standardOnly: z.literal('true').optional(), search: z.string().trim().max(100).default('') }).strict().parse(req.query);
    const args = [input.muscleGroupId ?? null, input.type ?? null, input.search,input.standardOnly ? null : res.locals.auth.id,!!input.assignable];
    const where = "WHERE ($1::uuid IS NULL OR e.muscle_group_id=$1) AND ($2::text IS NULL OR e.type=$2) AND strpos(lower(e.name),lower($3))>0 AND (e.user_id IS NULL OR (e.user_id=$4 AND (NOT $5::boolean OR e.exercise_db_id IS NOT NULL)))";
    const total = Number((await pool.query(`SELECT count(*) FROM exercises e ${where}`, args)).rows[0].count);
    const { rows } = await pool.query(`SELECT e.id,e.name,e.type,e.exercise_db_id AS "exerciseDbId",e.user_id IS NOT NULL AS "personal",e.muscle_group_id AS "muscleGroupId",m.name AS "muscleGroup" FROM exercises e JOIN muscle_groups m ON m.id=e.muscle_group_id ${where} ORDER BY e.name,e.id LIMIT $6 OFFSET $7`, [...args,input.pageSize,(input.page-1)*input.pageSize]);
    res.json({ items: rows, page: input.page, pageSize: input.pageSize, total });
  });
  return router;
}
