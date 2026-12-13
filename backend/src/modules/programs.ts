import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { HttpError, pagination, uuid } from '../http.js';
import { missing, paths, scoped, type Owner } from './associations.js';

const name = z.string().trim().min(1).max(120);
const target = z.object({
  exerciseId: uuid, targetSets: z.int().min(1).max(100), targetReps: z.int().min(1).max(1000)
}).strict();
const program = z.object({
  name, description: z.string().trim().max(1000).nullish(), isTemplate: z.boolean().optional(),
  days: z.array(z.object({
    id: uuid.optional(), name, weekday: z.int().min(1).max(7).nullish(),
    exercises: z.array(target).min(1)
  }).strict()).min(1)
}).strict();
type Plan = z.infer<typeof program>;
const allowed = 'p.user_id=$1 AND ($2::uuid IS NULL OR p.association_id=$2)';
const columns = `p.id,p.name,p.description,p.is_template AS "isTemplate",
  (SELECT json_agg(json_build_object('id',d.id,'name',d.name,'weekday',d.weekday,
    'sessionId',s.id,'exercises',(SELECT json_agg(json_build_object('exerciseId',e.id,'name',e.name,'exerciseDbId',e.exercise_db_id,
      'targetSets',x.target_sets,'targetReps',x.target_reps) ORDER BY x.position)
      FROM planned_exercises x JOIN exercises e ON e.id=x.exercise_id WHERE x.program_day_id=d.id))
    ORDER BY d.position)
   FROM program_days d LEFT JOIN workout_sessions s ON s.program_day_id=d.id AND s.status='in_progress' AND s.calendar_entry_id IS NULL
   WHERE d.program_id=p.id AND d.archived_at IS NULL) AS days`;

async function read(db: pg.PoolClient, owner: Owner, id: string) {
  const {rows} = await db.query(`SELECT ${columns} FROM programs p WHERE ${allowed} AND p.id=$3`,[owner.id,owner.associationId,id]);
  return rows[0] ?? missing();
}
// A trainer may explicitly assign a linked movement. Copy the local label and
// reference into the client's account, never the trainer's personal results.
async function assignMovements(db: pg.PoolClient, owner: Owner, items: Plan['days'][number]['exercises']) {
  const ids = items.map(x=>x.exerciseId);
  if (!owner.associationId) return ids;
  const {rows} = await db.query(`SELECT id,exercise_db_id FROM exercises
    WHERE id=ANY($1::uuid[]) AND user_id=$2 AND exercise_db_id IS NOT NULL`,[ids,owner.trainerId]);
  for (const source of rows) {
    // Keep an association's label independent of private entries and previous trainers.
    const findCopy = async () => (await db.query(`SELECT id FROM exercises WHERE user_id=$1 AND association_id=$2 AND exercise_db_id=$3`,
      [owner.id,owner.associationId,source.exercise_db_id])).rows[0];
    let copy = await findCopy();
    if (!copy) {
      for (const suffix of ['', ' · plan ' + randomUUID().slice(0,8)]) {
        const inserted = await db.query(`INSERT INTO exercises(user_id,association_id,name,muscle_group_id,type,exercise_db_id)
          SELECT $1,$2,left(name,120-length($4::text))||$4,muscle_group_id,type,exercise_db_id FROM exercises WHERE id=$3
          ON CONFLICT DO NOTHING RETURNING id`,[owner.id,owner.associationId,source.id,suffix]);
        copy = inserted.rows[0] ?? await findCopy();
        if (copy) break;
      }
    }
    if (!copy) throw new HttpError(409,'EXERCISE_CONFLICT','Exercițiul nu poate fi atribuit. Reîncearcă salvarea.');
    for (const [i,id] of ids.entries()) if (id.toLowerCase()===source.id) ids[i]=copy.id;
  }
  return ids;
}
async function save(db: pg.PoolClient, owner: Owner, input: Plan, id?: string) {
  const {name,description,days} = input;
  const ids = days.flatMap(day => day.id ? [day.id.toLowerCase()] : []);
  if (new Set(ids).size !== ids.length || (!id && ids.length) || (owner.associationId && input.isTemplate))
    throw new HttpError(422,'INVALID_PLAN','Verifică zilele și tipul programului.');
  if (id) {
    const current = (await db.query(`SELECT is_template FROM programs p WHERE ${allowed} AND p.id=$3 FOR UPDATE`,
      [owner.id,owner.associationId,id])).rows[0] ?? missing();
    if (input.isTemplate !== undefined && current.is_template !== input.isTemplate)
      throw new HttpError(422,'INVALID_TYPE','Tipul programului nu poate fi schimbat.');
    await db.query('UPDATE programs SET name=$2,description=$3 WHERE id=$1',[id,name,description]);
    // Free active positions for swapping days without changing their identities.
    const active = await db.query('UPDATE program_days SET archived_at=now() WHERE program_id=$1 AND archived_at IS NULL RETURNING id',[id]);
    const old = new Set(active.rows.map(d => d.id));
    if (ids.some(dayId => !old.has(dayId))) missing();
    const removed = [...old].filter(dayId => !ids.includes(dayId));
    if (removed.length && (await db.query(`SELECT 1 FROM calendar_entries c LEFT JOIN workout_sessions w ON w.calendar_entry_id=c.id
      WHERE c.program_day_id=ANY($1::uuid[]) AND w.id IS NULL LIMIT 1`,[removed])).rowCount)
      throw new HttpError(409,'DAY_SCHEDULED','Anulează mai întâi programările zilei eliminate.');
  } else {
    id = (await db.query(`INSERT INTO programs(user_id,association_id,name,description,is_template)
      VALUES($1,$2,$3,$4,$5) RETURNING id`,[owner.id,owner.associationId,name,description,input.isTemplate ?? false])).rows[0].id;
  }
  for (const [index,day] of days.entries()) {
    let dayId = day.id;
    if (dayId) {
      await db.query('UPDATE program_days SET name=$2,weekday=$3,position=$4,archived_at=NULL WHERE id=$1',
        [dayId,day.name,day.weekday,index+1]);
      await db.query('DELETE FROM planned_exercises WHERE program_day_id=$1',[dayId]);
    } else {
      dayId = (await db.query(`INSERT INTO program_days(program_id,user_id,name,weekday,position)
        VALUES($1,$2,$3,$4,$5) RETURNING id`,[id,owner.id,day.name,day.weekday,index+1])).rows[0].id;
    }
    const exerciseIds = await assignMovements(db,owner,day.exercises);
    const inserted = await db.query(`INSERT INTO planned_exercises(program_day_id,exercise_id,position,target_sets,target_reps)
      SELECT $1,e.id,x.position,x.sets,x.reps FROM unnest($2::uuid[],$3::int[],$4::int[]) WITH ORDINALITY
      AS x(id,sets,reps,position) JOIN exercises e ON e.id=x.id WHERE e.user_id IS NULL OR (e.user_id=$5 AND ($6::uuid IS NULL OR e.association_id=$6))`,
      [dayId,exerciseIds,day.exercises.map(x => x.targetSets),day.exercises.map(x => x.targetReps),owner.id,owner.associationId]);
    if (inserted.rowCount !== day.exercises.length) missing();
  }
  return read(db,owner,id!);
}
export function programsModule(pool: pg.Pool) {
  const router = Router();
  router.get(paths('/programs'),scoped(pool,async (db,owner,req) => {
    const {page,pageSize,template} = pagination.extend({template:z.enum(['true','false']).optional()}).strict().parse(req.query);
    const args = [owner.id,owner.associationId,template];
    const filter = `WHERE ${allowed} AND ($3::boolean IS NULL OR p.is_template=$3)`;
    const total = (await db.query(`SELECT count(*)::int AS total FROM programs p ${filter}`,args)).rows[0].total;
    const {rows} = await db.query(`SELECT ${columns} FROM programs p ${filter} ORDER BY p.name,p.id LIMIT $4 OFFSET $5`,[...args,pageSize,(page-1)*pageSize]);
    return {items:rows,total,page,pageSize};
  }));
  router.get(paths('/programs/:id'),scoped(pool,(db,owner,req) => read(db,owner,uuid.parse(req.params.id))));
  router.post(paths('/programs'),scoped(pool,async (db,owner,req,actor) => {
    const copy = z.object({templateId:uuid}).strict().safeParse(req.body);
    if (!copy.success) return save(db,owner,program.parse(req.body));
    const source = await read(db,{...owner,id:actor,associationId:null},copy.data.templateId);
    if (!source.isTemplate) missing();
    if (owner.associationId && (await db.query(`SELECT 1 FROM program_days d
      JOIN planned_exercises x ON x.program_day_id=d.id JOIN exercises e ON e.id=x.exercise_id
      WHERE d.program_id=$1 AND d.archived_at IS NULL AND e.user_id IS NOT NULL AND e.exercise_db_id IS NULL`,[source.id])).rowCount)
      throw new HttpError(422,'PRIVATE_EXERCISE','Pentru clienți, alege un șablon cu exerciții standard sau legate la ExerciseDB.');
    const days = source.days.map((d: Plan['days'][number]) => ({name:d.name,weekday:d.weekday,exercises:d.exercises}));
    return save(db,owner,{name:source.name,description:source.description,days});
  },201));
  router.put(paths('/programs/:id'),scoped(pool,(db,owner,req) => save(db,owner,program.parse(req.body),uuid.parse(req.params.id))));
  return router;
}
