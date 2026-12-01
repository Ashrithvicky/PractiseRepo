import { createDevelopmentPool, migrate } from './database.ts';

const pool = createDevelopmentPool(process.env.DATABASE_URL);
try {
  await migrate(pool);
  console.log('Database migrations completed.');
} finally {
  await pool.end();
}
