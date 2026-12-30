import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApi } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { SessionGuard } from '../dist/identity/session-guard.js';
import { digest } from '../dist/identity/auth/secrets.js';
import { checkRecovery, checkMissedReset } from './recovery.mjs';

const origin = 'http://localhost:5173';
const callback = 'http://localhost:3000/api/v1/auth/callback';

function signIdentity(flow, issuer, subject, privateKey) {
  return new SignJWT({
    sid: flow.sid,
    acr: flow.acr,
    auth_time: flow.authTime,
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

function passwordEvents(idp, events, subject) {
  idp.post('/realms/elearn/protocol/openid-connect/token', ({ body }) => {
    assert.equal(body.get('grant_type'), 'client_credentials');
    return { access_token: 'test-token', expires_in: 60 };
  });
  idp.get('/admin/realms/elearn/events', ({ query, headers }) => {
    assert.equal(headers.authorization, 'Bearer test-token');
    assert.equal(query.type, 'UPDATE_PASSWORD');
    assert.equal(query.user, subject);
    assert.equal(query.max, '1');
    return events;
  });
}

async function provider(t) {
  const idp = Fastify();
  t.after(() => idp.close());
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const keys = [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }];
  const subject = randomUUID();
  const codes = new Map();
  const events = [];
  idp.get('/realms/elearn/.well-known/openid-configuration', () => ({
    issuer,
    authorization_endpoint: issuer + '/auth',
    token_endpoint: issuer + '/token',
    end_session_endpoint: issuer + '/logout',
    jwks_uri: issuer + '/keys',
    code_challenge_methods_supported: ['S256'],
  }));
  idp.get('/realms/elearn/keys', () => ({ keys }));
  idp.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, body, done) => done(null, new URLSearchParams(body)),
  );
  passwordEvents(idp, events, subject);
  idp.post('/realms/elearn/token', async ({ body }, reply) => {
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
  const issuer = (await idp.listen({ port: 0, host: '127.0.0.1' })) + '/realms/elearn';
  return { issuer, codes, subject, privateKey, events };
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
      AUTH_EVENT_CLIENT_SECRET: randomUUID(),
    }),
  );
  t.after(() => app.close());
  await app.init();
  return { server: app.getHttpAdapter().getInstance(), guard: app.get(SessionGuard) };
}

function authorizationRequests(server, issuer, codes) {
  return async function begin(
    verified,
    intent = 'register',
    { acr = '1', sid = randomUUID(), authTime } = {},
  ) {
    const start = await server.inject({
      method: 'POST',
      url: '/api/v1/auth/' + intent,
      headers: { origin },
      payload: { returnTo: '/register/complete' },
    });
    assert.equal(start.statusCode, 200);
    assert.equal(start.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(start.json()), ['authorizationUrl']);
    const url = new URL(start.json().authorizationUrl);
    assert.equal(url.origin + url.pathname, issuer + '/auth');
    const params = url.searchParams;
    assert.equal(params.get('prompt'), intent === 'register' ? 'create' : 'login');
    assert.equal(params.get('code_challenge_method'), 'S256');
    assert.equal(params.get('redirect_uri'), callback);
    const browser = start.cookies.find((item) => item.name === 'elearn_login');
    assert(browser.httpOnly);
    assert.equal(browser.path, new URL(callback).pathname);
    const code = randomUUID();
    codes.set(code, {
      sid,
      authTime,
      acr,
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
  await t.test(
    'a missed password reset notification closes both browser sessions',
    async (child) => {
      const { issuer, codes, subject, events } = await provider(child);
      const { server } = await boot(child, appConfig, issuer);
      const begin = authorizationRequests(server, issuer, codes);
      await checkMissedReset(server, begin, events, subject);
    },
  );
  const { issuer, codes, subject, privateKey } = await provider(t);
  const { server, guard } = await boot(t, appConfig, issuer);
  const begin = authorizationRequests(server, issuer, codes);
  const { results, id } = await registrationCallbacks(admin, server, begin, { issuer, subject });
  await t.test('recovery, admin MFA and logout respect current session permissions', () =>
    checkRecovery(
      { server, guard, begin, admin, origin },
      { issuer, subject, privateKey },
      results,
      id,
    ),
  );
}

async function registrationCallbacks(admin, server, begin, { issuer, subject }) {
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
  for (const intent of ['login', 'forgot-password', 'register']) {
    const expired = await begin(true, intent);
    await admin.query(
      "UPDATE elearn.auth_login_flows SET expires_at=clock_timestamp()-interval '1 minute' WHERE state_hash=$1",
      [digest(new URL(expired.url, origin).searchParams.get('state'))],
    );
    assert.equal((await server.inject(expired)).json().code, 'INVALID_STATE');
  }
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
  return { results, id: registered[0].id };
}
