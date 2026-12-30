import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApi } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';

const origin = 'http://localhost:5173';
const callback = 'http://localhost:3000/api/v1/auth/callback';

function signIdentity(flow, issuer, subject, privateKey) {
  return new SignJWT({
    sid: randomUUID(),
    nonce: flow.nonce,
    email: 'student@example.invalid',
    email_verified: flow.verified,
    roles: ['ADMIN'],
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(issuer)
    .setSubject(subject)
    .setAudience('elearn-bff')
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(privateKey);
}

async function provider(t) {
  const idp = Fastify();
  t.after(() => idp.close());
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const keys = [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }];
  const subject = randomUUID();
  const codes = new Map();
  idp.get('/.well-known/openid-configuration', () => ({
    issuer,
    authorization_endpoint: issuer + '/auth',
    token_endpoint: issuer + '/token',
    end_session_endpoint: issuer + '/logout',
    jwks_uri: issuer + '/keys',
    code_challenge_methods_supported: ['S256'],
  }));
  idp.get('/keys', () => ({ keys }));
  idp.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => done(null, new URLSearchParams(body)),
  );
  idp.post('/token', async ({ body }, reply) => {
    const code = body.get('code');
    const flow = codes.get(code);
    codes.delete(code);
    const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');
    if (!flow || challenge !== flow.challenge)
      return reply.code(400).send({ error: 'invalid_grant' });
    const token = await signIdentity(flow, issuer, subject, privateKey);
    return {
      id_token: token,
      token_type: 'Bearer',
      access_token: randomUUID(),
      refresh_token: randomUUID(),
    };
  });
  const issuer = await idp.listen({ port: 0, host: '127.0.0.1' });
  return { issuer, codes, subject };
}

async function boot(t, appConfig, issuer) {
  const app = await createApi(
    readApiConfig({
      API_DB_PASSWORD: appConfig.password,
      API_DB_PORT: String(appConfig.port),
      API_LOG_LEVEL: 'silent',
      NODE_ENV: 'test',
      AUTH_ENABLED: 'true',
      AUTH_LOCAL_HTTP: 'true',
      AUTH_WEB_ORIGIN: origin,
      AUTH_CALLBACK_URL: callback,
      AUTH_ISSUER: issuer,
      AUTH_SEALING_KEY: randomBytes(32).toString('hex'),
      AUTH_CLIENT_SECRET: randomUUID(),
    }),
  );
  t.after(() => app.close());
  await app.init();
  return app.getHttpAdapter().getInstance();
}

function authorizationRequests(server, issuer, codes) {
  return async function begin(verified, intent = 'register') {
    const start = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/' + intent,
      headers: { origin },
      payload: { returnTo: '/register/complete' },
    });
    assert.equal(start.statusCode, 200);
    assert.equal(start.headers['cache-control'], 'no-store');
    const url = new URL(start.json().authorizationUrl);
    assert.equal(url.origin + url.pathname, issuer + '/auth');
    const params = url.searchParams;
    assert.equal(params.get('prompt'), intent === 'register' ? 'create' : null);
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.equal(params.get('redirect_uri'), callback);
    const browser = start.cookies.find((item) => item.name === 'elearn_login');
    assert(browser.httpOnly);
    assert.equal(browser.path, new URL(callback).pathname);
    const code = randomUUID();
    codes.set(code, {
      verified,
      nonce: params.get('nonce'),
      challenge: params.get('code_challenge'),
    });
    return {
      url: browser.path + '?' + new URLSearchParams({ code, state: params.get('state') }),
      headers: { cookie: 'elearn_login=' + browser.value },
    };
  };
}

export async function checkRegistration(t, admin, appConfig) {
  const { issuer, codes, subject } = await provider(t);
  const server = await boot(t, appConfig, issuer);
  const begin = authorizationRequests(server, issuer, codes);
  const users = async () =>
    (
      await admin.query(
        'SELECT u.id,r.role_code FROM elearn.users u LEFT JOIN elearn.user_roles r ON r.user_id=u.id WHERE issuer=$1 AND subject=$2',
        [issuer, subject],
      )
    ).rows;
  const denied = await begin(false);
  const rejected = await server.inject(denied);
  assert.equal(rejected.statusCode, 400);
  assert.equal(rejected.json().code, 'INVALID_STATE');
  assert.equal(rejected.cookies.length, 0);
  assert.deepEqual(await users(), []);
  const expired = await begin(true);
  await admin.query(
    "UPDATE elearn.auth_login_flows SET expires_at=clock_timestamp()-interval '1 minute' WHERE state_hash=$1",
    [
      createHash('sha256')
        .update(new URL(expired.url, origin).searchParams.get('state'))
        .digest('hex'),
    ],
  );
  assert.equal((await server.inject(expired)).json().code, 'INVALID_STATE');
  const first = await begin(true);
  const second = await begin(true);
  assert.equal(
    (await server.inject({ ...first, headers: second.headers })).json().code,
    'INVALID_STATE',
  );
  assert.deepEqual(await users(), []);
  const results = await Promise.all([server.inject(first), server.inject(second)]);
  for (const result of results) {
    assert.equal(result.statusCode, 303);
    assert.equal(result.headers.location, origin + '/register/complete');
    assert(result.cookies.some((item) => item.name === 'elearn_session' && item.httpOnly));
  }
  assert.equal((await server.inject(first)).json().code, 'INVALID_STATE');
  const registered = await users();
  assert.equal(registered.length, 1);
  assert.equal(registered[0].role_code, 'STUDENT');
  assert.equal((await server.inject(await begin(true, 'login'))).statusCode, 303);
  assert.deepEqual(await users(), registered);
}
