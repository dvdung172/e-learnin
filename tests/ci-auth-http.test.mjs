import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../apps/api/dist/app.js';
import { readApiConfig } from '../apps/api/dist/config.js';

await test('HTTP readiness and anonymous profile denial on a migrated database', async (t) => {
  const config = readApiConfig(process.env);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database.host, '127.0.0.1');
  assert(config.auth?.localHttp);
  const app = await createApi(config);
  t.after(() => app.close());
  await app.listen(0, config.host);
  const base = await app.getUrl();
  const get = (path) =>
    fetch(base + path, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  for (const path of ['/health/live', '/health/ready']) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  }
  const profile = await get('/api/v1/me');
  assert.equal(profile.status, 401);
  const problem = await profile.json();
  assert.equal(problem.status, 401);
  assert.equal(problem.code, 'SESSION_EXPIRED');
  assert.ok(problem.correlationId);
  assert.equal(problem.correlationId, profile.headers.get('x-correlation-id'));
});
