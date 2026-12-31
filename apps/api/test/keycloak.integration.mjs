import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { ApiDatabase } from '../dist/database.js';
import { digest } from '../dist/identity/auth/secrets.js';

const config = readApiConfig(process.env);
const auth = config.auth;
assert(auth?.localHttp && process.env.NODE_ENV !== 'production');
assert.equal(config.database.host, '127.0.0.1');
assert.equal(new URL(auth.issuer).hostname, '127.0.0.1');
assert(process.env.LOCAL_AUTH_TEST_PASSWORD);
const origin = auth.webOrigin;

async function signIn(url) {
  const page = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
  assert.equal(page.status, 200);
  const html = await page.text();
  const action = html.match(/<form[^>]+action="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  assert(action, 'Keycloak login form missing');
  assert.equal(new URL(action).origin, new URL(auth.issuer).origin);
  const cookie = page.headers
    .getSetCookie()
    .map((v) => v.split(';')[0])
    .join('; ');
  const result = await fetch(action, {
    method: 'POST',
    headers: { cookie },
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      username: 'local-student@example.invalid',
      password: process.env.LOCAL_AUTH_TEST_PASSWORD,
    }),
  });
  assert.equal(result.status, 302, 'Keycloak authorization failed');
  const callback = new URL(result.headers.get('location'));
  assert.equal(callback.origin + callback.pathname, auth.callback);
  assert(callback.searchParams.has('code'));
  return callback.pathname + callback.search;
}

async function login(server) {
  const start = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin },
    payload: { returnTo: '/courses' },
  });
  assert.equal(start.statusCode, 200);
  const url = new URL(start.json().authorizationUrl);
  assert.equal(url.origin, new URL(auth.issuer).origin);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert(url.searchParams.has('nonce'));
  const browser = start.cookies.find((item) => item.name === 'elearn_login');
  assert(browser.httpOnly);
  const callback = await signIn(url);
  const headers = { cookie: 'elearn_login=' + browser.value };
  assert.equal((await server.inject(callback)).statusCode, 400);
  const result = await server.inject({ url: callback, headers });
  assert.equal(result.statusCode, 303, 'Authorization callback failed');
  assert.equal(result.headers.location, origin + '/courses');
  assert.equal((await server.inject({ url: callback, headers })).statusCode, 400);
  const session = result.cookies.find((item) => item.name === 'elearn_session');
  assert(session.httpOnly);
  assert.equal(session.sameSite, 'Lax');
  return {
    cookie: 'elearn_session=' + session.value,
    csrf: result.cookies.find((item) => item.name === 'elearn_csrf').value,
    hash: digest(session.value),
  };
}

await test('Keycloak S256 authorization, browser binding, profile, CSRF and SSO logout', async (t) => {
  const app = await createApi({ ...config, logLevel: 'silent' });
  t.after(() => app.close());
  await app.init();
  const server = app.getHttpAdapter().getInstance();
  const { cookie, csrf, hash } = await login(server);
  const me = () => server.inject({ url: '/api/v1/me', headers: { cookie } });
  const profile = await me();
  assert.equal(profile.statusCode, 200);
  assert.deepEqual(profile.json().roles, ['STUDENT']);
  const db = app.get(ApiDatabase).client;
  const credential = await db
    .selectFrom('auth_session_credentials')
    .select('id')
    .where('token_hash', '=', hash)
    .executeTakeFirstOrThrow();
  const logout = (headers) =>
    server.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, origin, ...headers },
    });
  assert.equal((await logout({})).statusCode, 403);
  assert.equal((await me()).statusCode, 200);
  assert.equal((await logout({ 'x-csrf-token': csrf })).statusCode, 204);
  assert.equal((await me()).statusCode, 401);
  assert.equal((await logout({})).statusCode, 204);
  const job = await db
    .selectFrom('outbox')
    .select('sent_at')
    .where('dedupe_key', '=', credential.id)
    .executeTakeFirstOrThrow();
  assert(job.sent_at, 'SSO logout pending');
});

await test('Keycloak backchannel revokes the signed-in session', async (t) => {
  const app = await createApi({ ...config, logLevel: 'silent' });
  t.after(() => app.close());
  const server = app.getHttpAdapter().getInstance();
  let signedLogout;
  server.addHook('preHandler', async (request) => {
    if (request.url === '/api/v1/auth/backchannel-logout') signedLogout = request.body.logout_token;
  });
  await app.listen(config.port, '127.0.0.1');
  const { cookie, hash } = await login(server);
  const db = app.get(ApiDatabase).client;
  const row = await db
    .selectFrom('app_sessions')
    .select('oidc_sid')
    .where('token_hash', '=', hash)
    .executeTakeFirstOrThrow();
  const me = () => server.inject({ url: '/api/v1/me', headers: { cookie } });
  const invalid = await server.inject({
    url: '/api/v1/auth/backchannel-logout',
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: 'logout_token=invalid',
  });
  assert.equal(invalid.statusCode, 400);
  assert.equal((await me()).statusCode, 200);
  const base = new URL(auth.issuer).origin;
  const admin = await fetch(base + '/realms/master/protocol/openid-connect/token', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: 'elearn_local_admin',
      password: process.env.LOCAL_KEYCLOAK_ADMIN_PASSWORD,
    }),
  });
  assert.equal(admin.status, 200);
  const token = (await admin.json()).access_token;
  const terminated = await fetch(
    base + '/admin/realms/elearn/sessions/' + encodeURIComponent(row.oidc_sid),
    {
      method: 'DELETE',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { authorization: 'Bearer ' + token },
    },
  );
  assert.equal(terminated.status, 204);
  assert(signedLogout && signedLogout !== 'invalid');
  const replay = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/backchannel-logout',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({ logout_token: signedLogout }).toString(),
  });
  assert.equal(replay.statusCode, 200);
  assert.equal((await me()).statusCode, 401);
});

await test('local revocation survives a transient SSO failure and retry completes', async (t) => {
  const app = await createApi({ ...config, logLevel: 'silent' });
  t.after(() => app.close());
  await app.init();
  const server = app.getHttpAdapter().getInstance();
  const { cookie, csrf, hash } = await login(server);
  const db = app.get(ApiDatabase).client;
  const credential = await db
    .selectFrom('auth_session_credentials')
    .select('id')
    .where('token_hash', '=', hash)
    .executeTakeFirstOrThrow();
  const { Keycloak } = await import('../dist/identity/auth/keycloak.js');
  const { LogoutRetry } = await import('../dist/identity/auth/logout-retry.js');
  const failed = t.mock.method(app.get(Keycloak), 'endSession', async () => false);
  const result = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/logout',
    headers: { origin, cookie, 'x-csrf-token': csrf },
  });
  assert.equal(result.statusCode, 204);
  assert.equal((await server.inject({ url: '/api/v1/me', headers: { cookie } })).statusCode, 401);
  failed.mock.restore();
  const query = db
    .selectFrom('outbox')
    .select(['id', 'sent_at', 'tries'])
    .where('dedupe_key', '=', credential.id);
  const job = await query.executeTakeFirstOrThrow();
  assert.equal(job.sent_at, null);
  assert.equal(job.tries, 1);
  await db
    .updateTable('outbox')
    .set({ available_at: new Date(0) })
    .where('id', '=', job.id)
    .execute();
  await app.get(LogoutRetry).flush(job.id);
  const completed = await query.executeTakeFirstOrThrow();
  assert(completed.sent_at);
  assert.equal(completed.tries, 2);
});

await test('profile display name persists across Keycloak logout and re-login', async (t) => {
  const app = await createApi({ ...config, logLevel: 'silent' });
  t.after(() => app.close());
  await app.init();
  const server = app.getHttpAdapter().getInstance();
  const first = await login(server);
  const before = (
    await server.inject({ url: '/api/v1/me', headers: { cookie: first.cookie } })
  ).json();
  const updatedName = 'Updated Local Student';
  let active = first;
  try {
    const patch = await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { origin, cookie: active.cookie, 'x-csrf-token': active.csrf },
      payload: { displayName: '  ' + updatedName + '  ' },
    });
    assert.equal(patch.statusCode, 200);
    assert.deepEqual(patch.json(), { id: before.id, displayName: updatedName });
    assert.equal(
      (
        await server.inject({
          method: 'POST',
          url: '/api/v1/auth/logout',
          headers: { origin, cookie: active.cookie, 'x-csrf-token': active.csrf },
        })
      ).statusCode,
      204,
    );
    active = await login(server);
    const after = await server.inject({ url: '/api/v1/me', headers: { cookie: active.cookie } });
    assert.equal(after.statusCode, 200);
    assert.deepEqual(after.json(), { ...before, displayName: updatedName });
  } finally {
    await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { origin, cookie: active.cookie, 'x-csrf-token': active.csrf },
      payload: { displayName: before.displayName },
    });
    await server.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin, cookie: active.cookie, 'x-csrf-token': active.csrf },
    });
  }
});
