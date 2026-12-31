import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pino from 'pino';
import { createApi } from '../dist/app.js';
import { csrfFor } from '../dist/identity/auth/secrets.js';
import { accessPath } from '../dist/video/playback-access.js';
import { readApiConfig } from '../dist/config.js';

const defaults = { API_DB_PASSWORD: 'local-test', API_DB_PORT: '1', API_LOG_LEVEL: 'silent' };

async function boot(t, env = {}, logger) {
  const app = await createApi(readApiConfig({ ...defaults, ...env }), logger);
  t.after(() => app.close());
  await app.init();
  return app.getHttpAdapter().getInstance();
}

function problem(response, status, code) {
  assert.equal(response.statusCode, status, response.body);
  assert.match(response.headers['content-type'], /^application\/problem\+json/);
  const body = response.json();
  assert.deepEqual(Object.keys(body).sort(), [
    'code',
    'correlationId',
    'detail',
    'status',
    'title',
    'type',
  ]);
  assert.equal(body.code, code);
  assert.equal(body.status, status);
  assert.equal(body.correlationId, response.headers['x-correlation-id']);
  assert.match(body.correlationId, /^[0-9a-f-]{36}$/i);
  return body;
}

await test('invalid configuration fails with field names and omits supplied values', () => {
  assert.throws(() => readApiConfig({}), /database.password/);
  assert.throws(
    () => readApiConfig({ ...defaults, API_PORT: 'secret-fixture', API_CORS_ORIGINS: '*' }),
    (error) => /port, origins.0/.test(error.message) && !error.message.includes('secret-fixture'),
  );
});

await test('liveness stays up while PostgreSQL readiness returns a safe 503', async (t) => {
  const server = await boot(t);
  const id = randomUUID();
  const response = await server.inject({
    url: '/health/live',
    headers: { 'x-correlation-id': id },
  });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: 'ok' });
  assert.equal(response.headers['x-correlation-id'], id);
  const failed = await server.inject({
    url: '/health/ready',
    headers: { 'x-correlation-id': 'invalid' },
  });
  problem(failed, 503, 'DEPENDENCY_UNAVAILABLE');
  assert.equal(failed.headers['retry-after'], '2');
  assert.doesNotMatch(failed.body, /ECONNREFUSED|127\.0\.0\.1|stack/);
});

await test('enforces prefix, strict queries and session-required contract', async (t) => {
  const server = await boot(t);
  problem(await server.inject('/me'), 404, 'NOT_FOUND');
  problem(await server.inject('/api/v1/me?role=ADMIN'), 400, 'INVALID_REQUEST');
  const missing = await server.inject('/api/v1/me');
  problem(missing, 401, 'SESSION_EXPIRED');
  assert.equal(missing.headers['cache-control'], 'no-store');
  problem(
    await server.inject({ url: '/api/v1/me', headers: { cookie: 'elearn_session=invalid' } }),
    401,
    'SESSION_EXPIRED',
  );
});

await test('allows credentialed CORS only for configured origins', async (t) => {
  const server = await boot(t);
  const headers = {
    'access-control-request-method': 'GET',
    'access-control-request-headers': 'x-correlation-id',
  };
  const allowed = await server.inject({
    method: 'OPTIONS',
    url: '/api/v1/me',
    headers: { ...headers, origin: 'http://localhost:5173' },
  });
  assert.equal(allowed.statusCode, 204);
  assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.equal(allowed.headers['access-control-allow-credentials'], 'true');
  const patchAllowed = await server.inject({
    method: 'OPTIONS',
    url: '/api/v1/me',
    headers: {
      'access-control-request-method': 'PATCH',
      'access-control-request-headers': 'content-type,x-csrf-token,x-correlation-id',
      origin: 'http://localhost:5173',
    },
  });
  assert.equal(patchAllowed.statusCode, 204);
  assert.equal(patchAllowed.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.match(patchAllowed.headers['access-control-allow-methods'], /PATCH/);
  const denied = await server.inject({
    method: 'OPTIONS',
    url: '/api/v1/me',
    headers: { ...headers, origin: 'https://other.invalid' },
  });
  assert.equal(denied.headers['access-control-allow-origin'], undefined);
});

await test('throttles API calls, sends Retry-After and exempts health probes', async (t) => {
  const server = await boot(t, { API_RATE_LIMIT: '1' });
  problem(await server.inject('/api/v1/me'), 401, 'SESSION_EXPIRED');
  const limited = await server.inject('/api/v1/me');
  problem(limited, 429, 'RATE_LIMITED');
  assert(Number(limited.headers['retry-after']) >= 1);
  assert.equal((await server.inject('/health/live')).statusCode, 200);
  assert.equal((await server.inject('/health/live')).statusCode, 200);
});

await test('publishes Swagger UI and OpenAPI for implemented operations', async (t) => {
  const server = await boot(t);
  assert.equal((await server.inject('/docs')).statusCode, 200);
  const spec = (await server.inject('/docs/openapi.json')).json();
  assert.deepEqual(Object.keys(spec.paths).sort(), [
    '/api/v1/auth/backchannel-logout',
    '/api/v1/auth/callback',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/login',
    '/api/v1/auth/logout',
    '/api/v1/auth/register',
    '/api/v1/lessons/{id}/playback',
    '/api/v1/me',
    '/api/v1/videos/upload-session',
    '/api/v1/videos/{id}/complete',
    '/api/v1/videos/{id}/parts/sign',
    '/api/v1/videos/{id}/status',
    '/health/live',
    '/health/ready',
  ]);
  const playback = spec.paths['/api/v1/lessons/{id}/playback'].post;
  assert.match(playback.responses['403'].description, /NO_ACCESS/);
  assert.match(playback.responses['401'].description, /SESSION_EXPIRED/);
  const status = spec.paths['/api/v1/videos/{id}/status'].get;
  assert.match(status.responses['404'].description, /VIDEO_NOT_FOUND/);
  const operation = spec.paths['/api/v1/me'].get;
  assert.deepEqual(operation.security, [{ session: [] }]);
  assert(operation.responses['401'].content['application/problem+json']);
  const patchOperation = spec.paths['/api/v1/me'].patch;
  assert(patchOperation);
  assert.deepEqual(patchOperation.security, [{ session: [] }]);
  assert(patchOperation.responses['200']);
  assert(patchOperation.responses['401'].content['application/problem+json']);
  assert(patchOperation.responses['403'].content['application/problem+json']);
  assert(patchOperation.responses['422'].content['application/problem+json']);
  assert.equal(spec.components.securitySchemes.session.name, 'elearn_session');
});

await test('can disable public docs and logs correlation without sensitive request data', async (t) => {
  const lines = [];
  const logger = pino(
    { timestamp: pino.stdTimeFunctions.isoTime },
    { write: (line) => lines.push(JSON.parse(line)) },
  );
  const server = await boot(t, { API_DOCS_ENABLED: 'false' }, logger);
  problem(await server.inject('/docs/openapi.json'), 404, 'NOT_FOUND');
  const id = randomUUID();
  await server.inject({
    url: '/api/v1/me?example=private-query-fixture',
    headers: {
      'x-correlation-id': id,
      cookie: 'elearn_session=private-cookie-fixture',
      authorization: 'Bearer private-auth-fixture',
    },
  });
  const log = lines.find((line) => line.correlationId === id);
  assert.equal(log.event, 'http.response');
  assert.equal(log.route, '/api/v1/me');
  assert.equal(log.status, 400);
  assert.doesNotMatch(JSON.stringify(lines), /private-(query|cookie|auth)-fixture/);
});

function localAuth(origin) {
  return {
    NODE_ENV: 'test',
    AUTH_ENABLED: 'true',
    AUTH_LOCAL_HTTP: 'true',
    AUTH_WEB_ORIGIN: origin,
    AUTH_CALLBACK_URL: 'http://localhost:3000/api/v1/auth/callback',
    AUTH_ISSUER: 'http://localhost:8080/realms/elearn',
    AUTH_SEALING_KEY: 'a'.repeat(64),
    AUTH_CLIENT_SECRET: 'x'.repeat(32),
    AUTH_EVENT_CLIENT_SECRET: randomUUID(),
  };
}

await test('rejects untrusted origins, ambiguous return paths and client-supplied roles before starting OIDC', async (t) => {
  const origin = 'http://localhost:5173';
  const env = localAuth(origin);
  assert.throws(
    () => readApiConfig({ ...defaults, ...env, NODE_ENV: 'production' }),
    /origin policy/,
  );
  assert.throws(
    () => readApiConfig({ ...defaults, ...env, AUTH_EVENT_CLIENT_SECRET: undefined }),
    /eventClientSecret/,
  );
  assert.throws(
    () => readApiConfig({ ...defaults, ...env, AUTH_EVENT_CLIENT_SECRET: env.AUTH_CLIENT_SECRET }),
    /separate auth client secrets/,
  );
  const server = await boot(t, { ...env, AUTH_ISSUER: 'http://127.0.0.1:1/realms/elearn' });
  for (const intent of ['login', 'register', 'forgot-password']) {
    const start = (payload, source = origin) =>
      server.inject({
        method: 'POST',
        url: `/api/v1/auth/${intent}`,
        headers: { origin: source },
        payload,
      });
    problem(await start({}, 'https://untrusted.invalid'), 403, 'FORBIDDEN');
    problem(
      await start({ email: 'local@example.invalid', password: 'fixture' }),
      400,
      'INVALID_REQUEST',
    );
    problem(await start({ email: 'local@example.invalid' }), 400, 'INVALID_REQUEST');
    problem(await start({ role: 'ADMIN' }), 400, 'INVALID_REQUEST');
    const unavailable = await start({});
    problem(unavailable, 503, 'IDP_UNAVAILABLE');
    assert.equal(unavailable.cookies.length, 0);
    for (const returnTo of [
      '//untrusted.invalid',
      '/a/..//untrusted.invalid',
      '/%2funtrusted.invalid',
      'https://untrusted.invalid',
    ]) {
      problem(await start({ returnTo }), 400, 'BAD_RETURN');
    }
  }
});

await test('limits login and password recovery attempts', async (t) => {
  const origin = 'http://localhost:5173';
  const server = await boot(t, { ...localAuth(origin), API_RATE_LIMIT: '1' });
  for (const intent of ['login', 'forgot-password']) {
    const start = () =>
      server.inject({
        method: 'POST',
        url: '/api/v1/auth/' + intent,
        headers: { origin },
        payload: { returnTo: '//invalid' },
      });
    problem(await start(), 400, 'BAD_RETURN');
    problem(await start(), 429, 'RATE_LIMITED');
  }
});

await test('role guard enforces membership and requires MFA for administrator actions', async () => {
  const { Reflector } = await import('@nestjs/core');
  const { SessionGuard, RequireRoles } = await import('../dist/identity/session-guard.js');
  const request = { cookies: {} };
  const identity = { profile: { roles: [] }, mfa: false };
  const guard = new SessionGuard({ read: async () => identity }, new Reflector());
  for (const role of ['STUDENT', 'INSTRUCTOR', 'REVIEWER', 'OPERATOR', 'ADMIN']) {
    class Resource {}
    RequireRoles(role)(Resource);
    const context = {
      getClass: () => Resource,
      getHandler: () => Resource.prototype.constructor,
      switchToHttp: () => ({ getRequest: () => request }),
    };
    identity.profile.roles = [];
    await assert.rejects(guard.canActivate(context), { code: 'FORBIDDEN' });
    identity.profile.roles = [role];
    if (role === 'ADMIN') {
      await assert.rejects(guard.canActivate(context), { code: 'FORBIDDEN' });
      identity.mfa = true;
    }
    assert.equal(await guard.canActivate(context), true);
  }
});

await test('video access separates learning, review, ownership and operations for combined roles', () => {
  const administrator = new Set(['ADMIN']);
  const instructor = new Set(['ADMIN', 'INSTRUCTOR']);
  const reviewer = new Set(['OPERATOR', 'REVIEWER']);
  const learner = new Set(['STUDENT', 'INSTRUCTOR']);
  for (const mode of ['STATUS', 'PREVIEW', 'LEARN']) {
    assert.equal(accessPath(administrator, mode, true), undefined);
    assert.equal(accessPath(new Set(), mode, false), undefined);
    assert.equal(accessPath(instructor, mode, false), undefined);
  }
  assert.equal(accessPath(instructor, 'LEARN', true), undefined);
  assert.equal(accessPath(instructor, 'PREVIEW', true), 'owner');
  assert.equal(accessPath(reviewer, 'STATUS', false), 'operator');
  assert.equal(accessPath(reviewer, 'PREVIEW', false), 'reviewer');
  assert.equal(accessPath(reviewer, 'PREVIEW', true), undefined);
  assert.equal(accessPath(reviewer, 'LEARN', false), undefined);
  assert.equal(accessPath(learner, 'LEARN', true), 'student');
  assert.equal(accessPath(learner, 'STATUS', true), 'owner');
});

await test('validates PATCH /api/v1/me origin, session, csrf, query and body strictly', async (t) => {
  const origin = 'http://localhost:5173';
  const server = await boot(t);
  const token = randomBytes(32).toString('base64url');
  const csrf = csrfFor(token);
  const patch = (payload, headers = {}, url = '/api/v1/me') =>
    server.inject({
      method: 'PATCH',
      url,
      headers: {
        origin,
        cookie: 'elearn_session=' + token,
        'x-csrf-token': csrf,
        ...headers,
      },
      payload,
    });

  problem(
    await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { cookie: 'elearn_session=' + token, 'x-csrf-token': csrf },
      payload: { displayName: 'Valid' },
    }),
    403,
    'FORBIDDEN',
  );
  problem(
    await patch({ displayName: 'Valid' }, { origin: 'https://untrusted.invalid' }),
    403,
    'FORBIDDEN',
  );
  problem(
    await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { origin },
      payload: { displayName: 'Valid' },
    }),
    401,
    'SESSION_EXPIRED',
  );
  problem(
    await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { origin, cookie: 'elearn_session=' + token },
      payload: { displayName: 'Valid' },
    }),
    403,
    'FORBIDDEN',
  );
  problem(
    await patch(
      { displayName: 'Valid' },
      { 'x-csrf-token': csrfFor(randomBytes(32).toString('base64url')) },
    ),
    403,
    'FORBIDDEN',
  );
  problem(
    await patch({ displayName: 'Valid' }, {}, '/api/v1/me?role=ADMIN'),
    400,
    'INVALID_REQUEST',
  );
  for (const invalid of [
    { displayName: '' },
    { displayName: '   ' },
    { displayName: 'a'.repeat(121) },
    { displayName: 'Valid', id: randomUUID() },
    { displayName: 'Valid', email: 'other@example.invalid' },
    { displayName: 'Valid', roles: ['ADMIN'] },
    { displayName: 'Valid', status: 'ACTIVE' },
  ]) {
    const failed = await patch(invalid);
    problem(failed, 422, 'INVALID_PROFILE');
    assert.equal(failed.headers['cache-control'], 'no-store');
  }
});
