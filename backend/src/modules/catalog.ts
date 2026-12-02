import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { pagination, uuid } from '../http.js';
export function catalogModule(pool: pg.Pool) {
  const router = Router();
  router.get('/muscle-groups', async (_req, res) => res.json((await pool.query('SELECT id,name FROM muscle_groups ORDER BY name')).rows));
  router.get('/exercises', async (req, res) => {
    const input = pagination.extend({ muscleGroupId: uuid.optional(), type: z.enum(['barbell','dumbbell','machine','cable','bodyweight']).optional(), search: z.string().trim().max(100).default('') }).strict().parse(req.query);
    const args = [input.muscleGroupId ?? null, input.type ?? null, input.search];
    const where = "WHERE ($1::uuid IS NULL OR e.muscle_group_id=$1) AND ($2::text IS NULL OR e.type=$2) AND strpos(lower(e.name),lower($3))>0";
    const total = Number((await pool.query(`SELECT count(*) FROM exercises e ${where}`, args)).rows[0].count);
    const { rows } = await pool.query(`SELECT e.id,e.name,e.type,e.muscle_group_id AS "muscleGroupId",m.name AS "muscleGroup" FROM exercises e JOIN muscle_groups m ON m.id=e.muscle_group_id ${where} ORDER BY e.name,e.id LIMIT $4 OFFSET $5`, [...args,input.pageSize,(input.page-1)*input.pageSize]);
    res.json({ items: rows, page: input.page, pageSize: input.pageSize, total });
  });
  return router;
}
