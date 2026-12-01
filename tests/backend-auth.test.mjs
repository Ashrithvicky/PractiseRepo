import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createKeycloakReadinessCheck, createKeycloakVerifier, createTokenVerifier } from '../server-next/identity.ts';
import { parseBackendConfig } from '../server-next/config.ts';

const issuer = 'http://127.0.0.1:8080/realms/staydesk';
const audience = 'staydesk-api';

test('Keycloak access tokens require signature, issuer, audience, expiry and subject', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256', use: 'sig' };
  const verify = createTokenVerifier({ issuer, audience }, createLocalJWKSet({ keys: [jwk] }));
  const token = (claims = {}, exp = '5m', signedIssuer = issuer, signedAudience = audience) => {
    let builder = new SignJWT({ typ: 'Bearer', ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(signedIssuer).setAudience(signedAudience);
    if (exp) builder = builder.setExpirationTime(exp);
    return builder.sign(privateKey);
  };
  assert.deepEqual(await verify(await token({ sub: 'user-1' })), { subject: 'user-1' });
  await assert.rejects(verify(await token({ sub: 'user-1' }, '5m', 'https://other.invalid')));
  await assert.rejects(verify(await token({ sub: 'user-1' }, '5m', issuer, 'other-api')));
  await assert.rejects(verify(await token({ sub: 'user-1' }, '1 second ago')));
  await assert.rejects(verify(await token({ sub: 'user-1' }, null)));
  await assert.rejects(verify(await token()));
  await assert.rejects(verify(await token({ sub: 'user-1', typ: 'ID' })));
  const otherKey = await generateKeyPair('RS256');
  const forged = await new SignJWT({ sub: 'user-1', typ: 'Bearer' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).setIssuer(issuer)
    .setAudience(audience).setExpirationTime('5m').sign(otherKey.privateKey);
  await assert.rejects(verify(forged));
});

test('development configuration accepts only an explicit local Keycloak issuer', () => {
  assert.deepEqual(parseBackendConfig({ KEYCLOAK_ISSUER: issuer, KEYCLOAK_AUDIENCE: audience }), {
    issuer, audience, port: 5100,
  });
  assert.throws(() => parseBackendConfig({}));
  assert.throws(() => parseBackendConfig({ KEYCLOAK_ISSUER: 'http://example.com/realms/staydesk', KEYCLOAK_AUDIENCE: audience }));
  assert.throws(() => parseBackendConfig({ KEYCLOAK_ISSUER: issuer, KEYCLOAK_AUDIENCE: audience, NODE_ENV: 'production' }));
  assert.throws(() => parseBackendConfig({ KEYCLOAK_ISSUER: issuer, KEYCLOAK_AUDIENCE: audience, BACKEND_PORT: '0' }));
});

test('Keycloak verifier loads public keys from its configured realm', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'local-key', alg: 'RS256', use: 'sig' };
  const server = createServer((request, response) => {
    if (request.url !== '/realms/test/protocol/openid-connect/certs') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys: [jwk] }));
  });
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const localIssuer = `http://127.0.0.1:${server.address().port}/realms/test`;
  try {
    const token = await new SignJWT({ sub: 'local-user', typ: 'Bearer' })
      .setProtectedHeader({ alg: 'RS256', kid: 'local-key' })
      .setIssuer(localIssuer).setAudience(audience).setExpirationTime('5m').sign(privateKey);
    assert.deepEqual(await createKeycloakVerifier({ issuer: localIssuer, audience })(token), { subject: 'local-user' });
    await createKeycloakReadinessCheck({ issuer: localIssuer, audience })();
    await assert.rejects(createKeycloakReadinessCheck({ issuer: `${localIssuer}-missing`, audience })());
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
