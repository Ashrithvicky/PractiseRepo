import { createBackendApp } from './app.ts';
import { parseBackendConfig } from './config.ts';
import { createKeycloakReadinessCheck, createKeycloakVerifier } from './identity.ts';
import { createDevelopmentPool } from './database.ts';
import { createPostgresStorage } from './postgresStorage.ts';

const config = parseBackendConfig(process.env);
const pool = createDevelopmentPool(process.env.DATABASE_URL);
const app = createBackendApp(createKeycloakVerifier(config), createPostgresStorage(pool), createKeycloakReadinessCheck(config));
app.listen(config.port, '127.0.0.1', () => {
  console.log(`Development backend listening on 127.0.0.1:${config.port}`);
});
