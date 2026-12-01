import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

export interface IdentityConfig {
  issuer: string;
  audience: string;
}

export interface Identity {
  subject: string;
}

type KeyResolver = ReturnType<typeof createRemoteJWKSet>;

export class InvalidAccessToken extends Error {
  constructor() {
    super('Invalid access token');
    this.name = 'InvalidAccessToken';
  }
}

export function createTokenVerifier(config: IdentityConfig, keys: KeyResolver) {
  return async (token: string): Promise<Identity> => {
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ['RS256'],
        requiredClaims: ['iss', 'aud', 'sub', 'exp'],
      });
      if (payload.typ !== 'Bearer' || typeof payload.sub !== 'string' || !payload.sub.trim()) {
        throw new InvalidAccessToken();
      }
      return { subject: payload.sub };
    } catch (error) {
      if (error instanceof InvalidAccessToken ||
          error instanceof errors.JWTExpired ||
          error instanceof errors.JWTClaimValidationFailed ||
          error instanceof errors.JWTInvalid ||
          error instanceof errors.JWSInvalid ||
          error instanceof errors.JWSSignatureVerificationFailed ||
          error instanceof errors.JWKSNoMatchingKey ||
          error instanceof errors.JOSEAlgNotAllowed ||
          error instanceof errors.JOSENotSupported) {
        throw new InvalidAccessToken();
      }
      throw error;
    }
  };
}

export function createKeycloakVerifier(config: IdentityConfig) {
  const keys = createRemoteJWKSet(new URL(`${config.issuer}/protocol/openid-connect/certs`));
  return createTokenVerifier(config, keys);
}

export function createKeycloakReadinessCheck(config: IdentityConfig) {
  return async (): Promise<void> => {
    const response = await fetch(`${config.issuer}/protocol/openid-connect/certs`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Identity provider is unavailable');
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || !('keys' in body) ||
        !Array.isArray(body.keys) || body.keys.length === 0) {
      throw new Error('Identity provider keys are unavailable');
    }
  };
}
