import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { HttpError, localDate, ordered, uuid } from '../http.js';
import { missing, paths, scoped, type Owner } from './associations.js';

export async function lockDay(db: pg.PoolClient, id: string, owner: Owner) {
  const {rows} = await db.query(`SELECT d.id,d.name FROM program_days d JOIN programs p ON p.id=d.program_id
    WHERE d.id=$1 AND d.user_id=$2 AND d.archived_at IS NULL AND NOT p.is_template
    AND ($3::uuid IS NULL OR p.association_id=$3) FOR UPDATE OF d`,[id,owner.id,owner.associationId]);
  return rows[0] ?? missing();
}
export async function lockEntry(db: pg.PoolClient, id: string, owner: Owner) {
  const {rows} = await db.query(`SELECT program_day_id FROM calendar_entries WHERE id=$1 AND user_id=$2
    AND ($3::uuid IS NULL OR association_id=$3) FOR UPDATE`,[id,owner.id,owner.associationId]);
  if (!rows.length) missing();
  const session = await db.query('SELECT id FROM workout_sessions WHERE calendar_entry_id=$1',[id]);
  return {dayId:rows[0].program_day_id,sessionId:session.rows[0]?.id};
}
const returning = `RETURNING id,program_day_id AS "programDayId",scheduled_date::text AS "scheduledDate"`;
const schedule = z.object({scheduledDate:localDate});
export function calendarModule(pool: pg.Pool) {
  const router = Router();
  router.get(paths('/calendar'),scoped(pool,async (db,owner,req) => {
    const range = z.object({from:localDate,to:localDate}).strict().parse(req.query);
    ordered(range);
    // Scheduled results stay on the scheduled date. Other sessions use the owner's local start day.
    const {rows} = await db.query(`WITH entries AS (
      SELECT c.scheduled_date AS day,c.id AS entry,c.program_day_id AS source,w.id AS session,
        coalesce(w.name_snapshot,d.name) AS name,coalesce(w.status,'planned') AS status,
        ($5::uuid IS NULL OR c.association_id IS NOT DISTINCT FROM $5) AS editable
      FROM calendar_entries c JOIN program_days d ON d.id=c.program_day_id
      LEFT JOIN workout_sessions w ON w.calendar_entry_id=c.id
      WHERE c.user_id=$1 AND c.scheduled_date BETWEEN $2::date AND $3::date
      UNION ALL
      SELECT (started_at AT TIME ZONE $4)::date,NULL,program_day_id,id,name_snapshot,status,false
      FROM workout_sessions WHERE user_id=$1 AND calendar_entry_id IS NULL
        AND started_at >= ($2::date::timestamp AT TIME ZONE $4)
        AND started_at < (($3::date+1)::timestamp AT TIME ZONE $4)
    )
    SELECT day::text AS date,entry AS "calendarEntryId",session AS "sessionId",name,status,
      editable AND session IS NULL AS "canEdit",
      CASE WHEN session IS NULL THEN
        (SELECT json_agg(json_build_object('name',e.name,'exerciseDbId',e.exercise_db_id,'targetSets',x.target_sets,'targetReps',x.target_reps) ORDER BY x.position)
         FROM planned_exercises x JOIN exercises e ON e.id=x.exercise_id WHERE x.program_day_id=source)
      ELSE
        (SELECT json_agg(json_build_object('name',exercise_name_snapshot,'exerciseDbId',e.exercise_db_id,'targetSets',target_sets,'targetReps',target_reps) ORDER BY position)
         FROM session_exercises sx JOIN exercises e ON e.id=sx.exercise_id WHERE session_id=session)
      END AS exercises
    FROM entries ORDER BY day,name,entry,session`,[owner.id,range.from,range.to,owner.timezone,owner.associationId]);
    return {timezone:owner.timezone,entries:rows};
  }));
  router.post(paths('/calendar'),scoped(pool,async (db,owner,req) => {
    const input = schedule.extend({programDayId:uuid}).strict().parse(req.body);
    await lockDay(db,input.programDayId,owner);
    return (await db.query(`INSERT INTO calendar_entries(user_id,association_id,program_day_id,scheduled_date)
      VALUES($1,$2,$3,$4) ${returning}`,[owner.id,owner.associationId,input.programDayId,input.scheduledDate])).rows[0];
  },201));
  for (const method of ['patch','delete'] as const) {
    router[method](paths('/calendar/:id'),scoped(pool,async (db,owner,req) => {
      const id = uuid.parse(req.params.id);
      if ((await lockEntry(db,id,owner)).sessionId) throw new HttpError(409,'ALREADY_STARTED','Antrenamentul a început deja.');
      if (method === 'delete') return db.query('DELETE FROM calendar_entries WHERE id=$1',[id]);
      const {scheduledDate} = schedule.strict().parse(req.body);
      return (await db.query(`UPDATE calendar_entries SET scheduled_date=$2 WHERE id=$1 ${returning}`,[id,scheduledDate])).rows[0];
    },method === 'delete' ? 204 : 200));
  }
  return router;
}
