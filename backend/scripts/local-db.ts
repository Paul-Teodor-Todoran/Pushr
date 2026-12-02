// Development-only PostgreSQL launcher. Application code always uses a normal pg pool.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../src/config.js';
const config = readConfig(); const url = new URL(config.DATABASE_URL);
if (!['127.0.0.1','localhost'].includes(url.hostname)) throw new Error('db:local requires a localhost DATABASE_URL.');
const database = decodeURIComponent(url.pathname.slice(1));
if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(database)) throw new Error('Use an alphanumeric database name.');
const databaseDir = fileURLToPath(new URL('../../.local-postgres/',import.meta.url));
const postgres = new EmbeddedPostgres({ databaseDir, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), port: Number(url.port || 5432), persistent: true, initdbFlags: ['--encoding=UTF8','--locale=C'], postgresFlags: ['-h','localhost'] });
if (!existsSync(`${databaseDir}/PG_VERSION`)) await postgres.initialise();
await postgres.start();
const client = postgres.getPgClient('postgres','127.0.0.1'); await client.connect();
if (!(await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount) await client.query(`CREATE DATABASE "${database}"`);
await client.end();
console.log(`Local PostgreSQL ready on port ${url.port || 5432}. Data: .local-postgres/ (retained after shutdown).`);
console.log('Keep this terminal open; Ctrl+C stops the database.');
// embedded-postgres installs its own process-exit hook for shutdown.
setInterval(() => {},60_000);
