import fs from 'node:fs';
import type pg from 'pg';

export function managedPostgresConfig(connectionString: string): pg.PoolConfig & { connectionString: string } {
  const invalid = () => new Error('Invalid managed PostgreSQL demo configuration.');
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw invalid();
  }
  const sslModes = url.searchParams.getAll('sslmode');
  const bindings = url.searchParams.getAll('channel_binding');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.neon\.tech$/.test(url.hostname) ||
      (url.port && url.port !== '5432') || url.pathname !== '/staydesk_demo' ||
      !url.username || !url.password || url.hash ||
      sslModes.length !== 1 || !['require', 'verify-full'].includes(sslModes[0]) ||
      bindings.length > 1 || (bindings.length === 1 && bindings[0] !== 'require') ||
      [...url.searchParams.keys()].some((key) => key !== 'sslmode' && key !== 'channel_binding')) {
    throw invalid();
  }
  url.search = '';
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    enableChannelBinding: bindings.length === 1,
    options: '-c search_path=staydesk_app_dev',
    max: 10,
    connectionTimeoutMillis: 5000,
  };
}

export function managedPostgresConfigFromEnv(): pg.PoolConfig {
  if (process.env.NODE_ENV === 'production' || process.env.STAYDESK_MANAGED_DEMO !== 'true') {
    throw new Error('Managed PostgreSQL is available only in explicitly enabled demo mode.');
  }
  if (process.env.DATABASE_URL || !process.env.DATABASE_URL_FILE) {
    throw new Error('Managed demo requires DATABASE_URL_FILE and forbids DATABASE_URL.');
  }
  return managedPostgresConfig(fs.readFileSync(process.env.DATABASE_URL_FILE, 'utf8').trim());
}
