import type pg from 'pg';
import { PostgresAuthPersistence } from './authPersistence.ts';
import type { AuthPersistence } from './authContract.ts';
import { PostgresApplicationReadPersistence, type ApplicationReadPersistence } from './readPersistence.ts';
import { PostgresWritePersistence, type WritePersistence } from './writePersistence.ts';
import { PostgresPlatformPersistence, type PlatformPersistence } from './platformPersistence.ts';

export interface ApplicationPersistence {
  auth: AuthPersistence;
  reads: ApplicationReadPersistence;
  writes: WritePersistence;
  platform: PlatformPersistence;
}

export function createPostgresPersistence(pool: pg.Pool): ApplicationPersistence {
  return {
    auth: new PostgresAuthPersistence(pool),
    reads: new PostgresApplicationReadPersistence(pool),
    writes: new PostgresWritePersistence(pool),
    platform: new PostgresPlatformPersistence(pool),
  };
}
