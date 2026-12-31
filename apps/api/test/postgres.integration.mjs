import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createDatabase } from '@elearn/persistence';
import { startPostgres } from '../../../packages/persistence/test/postgres-fixture.mjs';
import { migrateDatabase } from '../../../packages/persistence/src/migrations.ts';
import { createApi } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { ApiDatabase } from '../dist/database.js';
import { csrfFor } from '../dist/identity/auth/secrets.js';
import { SessionStore } from '../dist/identity/auth/session-store.js';
import { checkVideoAccess } from './video-access.mjs';
import { checkUploadAccess } from './upload-access.mjs';
import { checkRegistration } from './registration.mjs';
import { checkGracefulShutdown } from './server-process.mjs';

async function user(client, status = 'ACTIVE') {
  const { rows } = await client.query(
    "INSERT INTO elearn.users(issuer,subject,email,display_name,status) VALUES ('test',$1,'local@example.invalid','Local User',$2) RETURNING id",
    [randomUUID(), status],
  );
  return rows[0].id;
}

async function session(client, userId, validUntil, revokedAt = null) {
  const token = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(token).digest('hex');
  await client.query(
    'INSERT INTO elearn.app_sessions(token_hash,user_id,oidc_sid,expires_at,revoked_at) VALUES ($1,$2,$3,$4,$5)',
    [digest, userId, randomUUID(), validUntil, revokedAt],
  );
  return token;
}

function getProfile(server, token) {
  return server.inject({ url: '/api/v1/me', headers: { cookie: 'elearn_session=' + token } });
}

function patchProfile(server, token, payload, headers = {}) {
  return server.inject({
    method: 'PATCH',
    url: '/api/v1/me',
    headers: {
      origin: 'http://localhost:5173',
      cookie: 'elearn_session=' + token,
      'x-csrf-token': csrfFor(token),
      ...headers,
    },
    payload,
  });
}

async function profileSnapshot(pool) {
  const [users, roles, courses] = await Promise.all([
    pool.query('SELECT id, email, display_name, status FROM elearn.users ORDER BY id'),
    pool.query('SELECT user_id, role_code FROM elearn.user_roles ORDER BY user_id, role_code'),
    pool.query('SELECT id, owner_id FROM elearn.courses ORDER BY id'),
  ]);
  return { users: users.rows, roles: roles.rows, courses: courses.rows };
}

async function rejectInactiveSessions(server, pool, { active, locked, future }) {
  const invalid = [
    await session(pool, active, new Date(0)),
    await session(pool, active, future, new Date()),
    await session(pool, locked, future),
    randomBytes(32).toString('base64url'),
  ];
  for (const denied of invalid) {
    const result = await getProfile(server, denied);
    assert.equal(result.statusCode, 401);
    assert.equal(result.json().code, 'SESSION_EXPIRED');
    assert.equal(result.headers['cache-control'], 'no-store');
  }
}

async function checkProfile(server, pool) {
  const active = await user(pool);
  const locked = await user(pool, 'LOCKED');
  await pool.query("INSERT INTO elearn.user_roles VALUES ($1,'STUDENT'),($2,'ADMIN')", [
    active,
    locked,
  ]);
  const future = new Date(Date.now() + 60_000);
  const token = await session(pool, active, future);
  const response = await getProfile(server, token);
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.json(), {
    id: active,
    displayName: 'Local User',
    email: 'local@example.invalid',
    roles: ['STUDENT'],
  });

  await rejectInactiveSessions(server, pool, { active, locked, future });
}

async function checkProfileUpdate(server, pool) {
  const userA = await user(pool);
  const userB = await user(pool);
  const locked = await user(pool, 'LOCKED');
  await pool.query(
    "INSERT INTO elearn.user_roles VALUES ($1,'STUDENT'),($2,'INSTRUCTOR'),($3,'ADMIN')",
    [userA, userB, locked],
  );
  await pool.query('INSERT INTO elearn.courses(owner_id) VALUES ($1)', [userB]);
  const future = new Date(Date.now() + 60_000);
  const tokenA = await session(pool, userA, future);
  const expiredToken = await session(pool, userA, new Date(0));
  const revokedToken = await session(pool, userA, future, new Date());
  const lockedToken = await session(pool, locked, future);

  const updated = await patchProfile(server, tokenA, { displayName: '  Alice Updated  ' });
  assert.equal(updated.statusCode, 200, updated.body);
  assert.equal(updated.headers['cache-control'], 'no-store');
  assert.deepEqual(updated.json(), { id: userA, displayName: 'Alice Updated' });

  const reread = await getProfile(server, tokenA);
  assert.equal(reread.statusCode, 200, reread.body);
  assert.deepEqual(reread.json(), {
    id: userA,
    displayName: 'Alice Updated',
    email: 'local@example.invalid',
    roles: ['STUDENT'],
  });

  const dbB = await pool.query('SELECT display_name FROM elearn.users WHERE id = $1', [userB]);
  assert.equal(dbB.rows[0].display_name, 'Local User');

  const before = await profileSnapshot(pool);
  const rejections = [
    [await patchProfile(server, tokenA, { displayName: '   ' }), 422, 'INVALID_PROFILE'],
    [
      await patchProfile(server, tokenA, { displayName: 'Hacker', roles: ['ADMIN'] }),
      422,
      'INVALID_PROFILE',
    ],
    [
      await patchProfile(server, tokenA, { displayName: 'Hacker', id: userB }),
      422,
      'INVALID_PROFILE',
    ],
    [
      await patchProfile(server, tokenA, { displayName: 'Hacker', email: 'x@example.invalid' }),
      422,
      'INVALID_PROFILE',
    ],
    [
      await patchProfile(
        server,
        tokenA,
        { displayName: 'Wrong CSRF' },
        { 'x-csrf-token': csrfFor(randomBytes(32).toString('base64url')) },
      ),
      403,
      'FORBIDDEN',
    ],
    [
      await patchProfile(
        server,
        tokenA,
        { displayName: 'Wrong Origin' },
        { origin: 'https://untrusted.invalid' },
      ),
      403,
      'FORBIDDEN',
    ],
    [await patchProfile(server, expiredToken, { displayName: 'Expired' }), 401, 'SESSION_EXPIRED'],
    [await patchProfile(server, revokedToken, { displayName: 'Revoked' }), 401, 'SESSION_EXPIRED'],
    [await patchProfile(server, lockedToken, { displayName: 'Locked' }), 401, 'SESSION_EXPIRED'],
  ];
  for (const [response, status, code] of rejections) {
    assert.equal(response.statusCode, status, response.body);
    assert.equal(response.json().code, code);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  assert.deepEqual(await profileSnapshot(pool), before);

  const same = await patchProfile(server, tokenA, { displayName: 'Alice Updated' });
  assert.equal(same.statusCode, 200, same.body);
  assert.deepEqual(same.json(), { id: userA, displayName: 'Alice Updated' });

  const again = await patchProfile(server, tokenA, { displayName: 'Alice Final' });
  assert.equal(again.statusCode, 200, again.body);
  assert.deepEqual(again.json(), { id: userA, displayName: 'Alice Final' });
}

async function checkLockedIdentity(app, server, pool) {
  const store = app.get(SessionStore);
  const identity = {
    subject: randomUUID(),
    sid: randomUUID(),
    issuedAt: Math.floor(Date.now() / 1000),
    email: 'locked@example.invalid',
    displayName: 'Lock Test',
    mfa: false,
    refresh: randomUUID(),
    refreshExpiresIn: 900,
  };
  const settings = {
    issuer: 'https://issuer.example.invalid',
    sealingKey: randomBytes(32).toString('hex'),
    sessionSeconds: 900,
  };
  const initial = await store.create(identity, settings);
  assert.equal((await getProfile(server, initial.token)).statusCode, 200);
  await pool.query("UPDATE elearn.users SET status='LOCKED' WHERE subject=$1", [identity.subject]);
  assert.equal((await getProfile(server, initial.token)).statusCode, 401);
  await assert.rejects(store.create(identity, settings), { code: 'ACCOUNT_LOCKED' });
}

await test(
  'checks PostgreSQL readiness, active sessions and role projections',
  { timeout: 150_000 },
  async (t) => {
    const { app: pool, admin, adminConfig, appConfig } = await startPostgres(t);
    const migrations = createDatabase(adminConfig, (error) => t.diagnostic(error.name));
    t.after(() => migrations.destroy());
    await migrateDatabase(migrations);

    const app = await createApi(
      readApiConfig({
        API_DB_PASSWORD: appConfig.password,
        API_DB_PORT: String(appConfig.port),
        API_LOG_LEVEL: 'silent',
      }),
    );
    t.after(() => app.close());
    await app.init();
    const server = app.getHttpAdapter().getInstance();

    assert.equal((await server.inject('/health/ready')).statusCode, 200);
    await checkProfile(server, pool);
    await t.test('updates only the authenticated active user display name', () =>
      checkProfileUpdate(server, pool),
    );
    await t.test('locked identities lose access and cannot obtain a new session', () =>
      checkLockedIdentity(app, server, pool),
    );

    await t.test(
      'registration requires verified email, binds a one-time callback and grants STUDENT once',
      (child) => checkRegistration(child, admin, appConfig),
    );

    await t.test('upload object access', (child) =>
      checkUploadAccess(child, app.get(ApiDatabase).client),
    );
    await t.test('playback and status object access', (child) =>
      checkVideoAccess(child, admin, appConfig),
    );
    app.get(ApiDatabase).beforeApplicationShutdown();
    assert.equal((await server.inject('/health/ready')).statusCode, 503);
    assert.equal((await server.inject('/health/live')).statusCode, 200);
    await t.test('closes a listening Oxc build gracefully on SIGTERM', () =>
      checkGracefulShutdown(appConfig),
    );
  },
);
