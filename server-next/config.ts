export interface BackendConfig {
  issuer: string;
  audience: string;
  port: number;
}

export function parseBackendConfig(env: NodeJS.ProcessEnv): BackendConfig {
  if (env.NODE_ENV === 'production') {
    throw new Error('This backend is for local development only and cannot run in production.');
  }
  const issuer = env.KEYCLOAK_ISSUER;
  const audience = env.KEYCLOAK_AUDIENCE;
  if (!issuer || !audience || audience.trim() !== audience || !audience.trim()) {
    throw new Error('KEYCLOAK_ISSUER and KEYCLOAK_AUDIENCE are required.');
  }
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new Error('KEYCLOAK_ISSUER must be a valid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      issuer.endsWith('/') || (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    throw new Error('KEYCLOAK_ISSUER must use HTTPS, or HTTP on localhost, without credentials, query, fragment or trailing slash.');
  }
  const port = Number(env.BACKEND_PORT || '5100');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('BACKEND_PORT must be a valid TCP port.');
  }
  return { issuer, audience, port };
}
