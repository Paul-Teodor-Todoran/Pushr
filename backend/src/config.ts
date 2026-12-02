import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
const schema = z.object({
  DATABASE_URL: z.string().min(1), JWT_SECRET: z.string().min(32),
  APP_ORIGIN: z.url().default('http://localhost:5173'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});
export function readConfig() { return schema.parse(process.env); }
export type Config = ReturnType<typeof readConfig>;
