import { readConfig } from '../config.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';
const pool = createPool(readConfig().DATABASE_URL);
try {
  if (process.argv[2] === 'migrate') await migrate(pool);
  else if (process.argv[2] === 'seed') await seed(pool);
  else throw new Error('Use migrate or seed');
  console.log('Database operation completed.');
} finally { await pool.end(); }
