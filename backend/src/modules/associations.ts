import { Router, type Request, type RequestHandler } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../database/db.js';
import { HttpError, uuid } from '../http.js';

export function missing(): never { throw new HttpError(404,'NOT_FOUND','Resursa nu a fost găsită.'); }
export const paths = (path: string) => [path, '/clients/:clientId' + path];
export type Owner = { id: string; timezone: string; associationId: string | null; trainerId?: string };
type Operation = (db: pg.PoolClient, owner: Owner, req: Request, actor: string) => Promise<unknown>;

// Keep the association locked until the operation finishes, including reads spanning several queries.
export function scoped(pool: pg.Pool, work: Operation, status = 200): RequestHandler {
  return async (req,res) => {
    const actor = res.locals.auth;
    const result = await transaction(pool, async db => {
      let owner: Owner = { id: actor.id, timezone: actor.timezone, associationId: null };
      if (req.params.clientId !== undefined) {
        const { rows } = await db.query(`SELECT u.id,u.timezone,a.id AS "associationId"
          FROM trainer_clients a JOIN users u ON u.id=a.client_id
          WHERE a.trainer_id=$1 AND a.client_id=$2 AND a.status='active' FOR SHARE OF a`,
          [actor.id,uuid.parse(req.params.clientId)]);
        owner = rows[0] ?? missing();
        owner.trainerId = actor.id;
      }
      return work(db,owner,req,actor.id);
    });
    if (status === 204) res.status(204).end();
    else res.status(status).json(result);
  };
}
export function associationsModule(pool: pg.Pool) {
  const router = Router();
  router.get('/associations', async (_req,res) => {
    const { rows } = await pool.query(`SELECT a.id,a.status,u.display_name AS name,
      CASE WHEN trainer_id=$1 THEN 'trainer' ELSE 'client' END AS role,
      CASE WHEN trainer_id=$1 AND status='active' THEN client_id END AS "clientId",
      CASE WHEN trainer_id=$1 AND status='active' THEN u.timezone END AS timezone
      FROM trainer_clients a JOIN users u ON u.id=CASE WHEN trainer_id=$1 THEN client_id ELSE trainer_id END
      WHERE $1 IN (trainer_id,client_id) AND status IN ('pending','active') ORDER BY invited_at DESC`,[res.locals.auth.id]);
    res.json(rows);
  });
  router.post('/associations', async (req,res) => {
    if (!res.locals.auth.isTrainer) missing();
    const {email} = z.object({email: z.email().max(254).toLowerCase()}).strict().parse(req.body);
    const client = (await pool.query('SELECT id FROM users WHERE email=$1 AND id<>$2',[email,res.locals.auth.id])).rows[0];
    if (!client) missing();
    const {rows} = await pool.query(`INSERT INTO trainer_clients(trainer_id,client_id) VALUES($1,$2)
      ON CONFLICT DO NOTHING RETURNING id,status`,[res.locals.auth.id,client.id]);
    if (!rows.length) throw new HttpError(409,'DUPLICATE','Există deja o invitație sau o asociere activă.');
    res.status(201).json(rows[0]);
  });
  router.patch('/associations/:id', async (req,res) => {
    const {action} = z.object({action: z.enum(['accept','decline','end'])}).strict().parse(req.body);
    const result = await transaction(pool, async db => {
      const row = (await db.query('SELECT * FROM trainer_clients WHERE id=$1 AND $2 IN (trainer_id,client_id) FOR UPDATE',
        [uuid.parse(req.params.id),res.locals.auth.id])).rows[0];
      if (!row || (action !== 'end' && row.client_id !== res.locals.auth.id)) missing();
      if (row.status !== (action === 'end' ? 'active' : 'pending')) throw new HttpError(409,'INVALID_STATE','Starea asocierii s-a schimbat.');
      const status = {accept:'active',decline:'declined',end:'ended'}[action];
      return (await db.query(`UPDATE trainer_clients SET status=$2,responded_at=coalesce(responded_at,now()),
        ended_at=CASE WHEN $2='ended' THEN now() END WHERE id=$1 RETURNING id,status`,[row.id,status])).rows[0];
    });
    res.json(result);
  });
  return router;
}
