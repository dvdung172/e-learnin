import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentUser } from '../apps/web/src/features/identity/session.ts';
import { ApiError } from '../apps/web/src/shared/api.ts';
import { UserError } from '../apps/web/src/shared/error.ts';

const profile = {
  id: 'd59b7b43-6bfc-4d4d-bb70-2e6bbb33c726',
  displayName: 'Test learner',
  email: 'learner@example.org',
  roles: ['STUDENT'],
};

await test('loads a profile without caching credentials or following redirects', async (t) => {
  const signal = new AbortController().signal;
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(profile));
  assert.deepEqual(await currentUser(signal), profile);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/api/v1/me');
  assert.equal(options.signal, signal);
  assert.equal(options.credentials, 'same-origin');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
});

await test('treats an expired session as anonymous', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  assert.equal(await currentUser(new AbortController().signal), null);
});

await test('preserves access denial instead of treating it as an expired session', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: 403, code: 'FORBIDDEN' }, { status: 403 }),
  );
  await assert.rejects(
    currentUser(new AbortController().signal),
    (error) => error instanceof ApiError && error.status === 403,
  );
});

await test('rejects an unrecognized profile role', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...profile, roles: ['UNKNOWN'] }));
  await assert.rejects(currentUser(new AbortController().signal), UserError);
});
