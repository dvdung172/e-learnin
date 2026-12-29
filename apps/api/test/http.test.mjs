import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pino from 'pino';
import { createApi } from '../dist/app.js';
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
  assert.deepEqual(Object.keys(spec.paths).sort(), ['/api/v1/me', '/health/live', '/health/ready']);
  const operation = spec.paths['/api/v1/me'].get;
  assert.deepEqual(operation.security, [{ session: [] }]);
  assert(operation.responses['401'].content['application/problem+json']);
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
