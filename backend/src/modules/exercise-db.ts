import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../http.js';

export const exerciseRef = z.string().regex(/^[A-Za-z0-9_-]{1,48}$/);
const tags = z.array(z.string().max(120)).max(50);
const exercise = z.object({
  exerciseId:exerciseRef, name:z.string().min(1).max(250),
  gifUrl:z.string().regex(/^https:\/\/static\.exercisedb\.dev\/media\/[\w.-]+\.gif(?:\?[^#]*)?$/),
  bodyParts:tags,equipments:tags,targetMuscles:tags,secondaryMuscles:tags,
  instructions:z.array(z.string().max(2000)).max(60)
});
const results = z.object({
  meta:z.object({total:z.int().nonnegative(),hasNextPage:z.boolean(),nextCursor:exerciseRef.nullish()}),
  data:z.array(exercise).max(25)
});
const query = z.object({
  name:z.string().trim().min(1).max(100).optional(), after:exerciseRef.optional(),
  bodyParts:z.string().max(50).optional(), equipments:z.string().max(50).optional()
}).strict();

async function retrieve<T>(path:string,schema:z.ZodType<T>,request:typeof fetch) {
  try {
    const response = await request('https://oss.exercisedb.dev/api/v1/exercises'+path,{
      signal:AbortSignal.timeout(7000),redirect:'error',headers:{Accept:'application/json'}
    });
    if (response.status===429) throw new HttpError(429,'EXERCISE_LIMIT','Limita ExerciseDB a fost atinsă. Reîncearcă peste un minut.');
    if (response.status===404) throw new HttpError(404,'EXERCISE_MISSING','Demonstrația nu mai este disponibilă în ExerciseDB.');
    if (response.ok) return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(503,'EXERCISE_UNAVAILABLE','ExerciseDB nu răspunde momentan. Biblioteca Pushr rămâne disponibilă.');
}

export function exerciseDbModule(request:typeof fetch = fetch) {
  const router = Router();
  router.get('/exercise-db',async (req,res)=>{
    const params = new URLSearchParams({limit:'12'});
    for (const [key,value] of Object.entries(query.parse(req.query))) if (value) params.set(key,value);
    const {meta,data} = await retrieve('?'+params,results,request);
    res.json({items:data,total:meta.total,next:meta.hasNextPage ? meta.nextCursor : null});
  });
  router.get('/exercise-db/:ref',async (req,res)=>{
    const ref = exerciseRef.parse(req.params.ref);
    const result = await retrieve('/'+ref,z.object({data:exercise.refine(x=>x.exerciseId===ref)}),request);
    res.json(result.data);
  });
  return router;
}
