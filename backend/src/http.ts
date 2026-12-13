import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const uuid = z.uuid();
export const pagination = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = res.locals.requestId;
  if (error instanceof z.ZodError) {
    const fields = Object.fromEntries(error.issues.map(issue => [issue.path.join('.'), issue.message]));
    return res.status(422).json({ error: { code: 'VALIDATION_ERROR', message: 'Verifică datele introduse.', fields }, requestId });
  }
  if (error instanceof HttpError) return res.status(error.status).json({ error: { code: error.code, message: error.message }, requestId });
  if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return res.status(409).json({ error: { code: 'CONFLICT', message: 'Adresa de email este deja folosită.' }, requestId });
  if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'JSON invalid.' }, requestId });
  if (error && typeof error === 'object' && 'status' in error && error.status === 413) return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Cererea este prea mare.' }, requestId });
  console.error(JSON.stringify({ requestId, event: 'request_failed', path: req.path }));
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Eroare de server. Reîncearcă.' }, requestId });
}
export const localDate = z.iso.date().refine(day => !day.startsWith('0000-'));
export const period = { from: localDate.optional(), to: localDate.optional() };
export function ordered({from,to}: {from?: string;to?: string}) {
  if (from && to && from > to) throw new HttpError(422,'INVALID_PERIOD','Data de început trebuie să fie înaintea datei de sfârșit sau egală cu aceasta.');
}
