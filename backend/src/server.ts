import { createApp } from './app.js';
import { readConfig } from './config.js';
import { createPool } from './database/db.js';
const config = readConfig(); const pool = createPool(config.DATABASE_URL);
await pool.query('SELECT 1');
const app = await createApp(pool,config);
const server = app.listen(config.PORT, '127.0.0.1', () => console.log(`Pushr API: http://localhost:${config.PORT}`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
