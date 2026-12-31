import assert from 'node:assert/strict';
import { localAdmin } from './provision-keycloak.mjs';

export async function verifyMfa(env, realm, runBrowser) {
  const { createDatabase } = await import('../packages/persistence/dist/index.js');
  const { readApiConfig } = await import('../apps/api/dist/config.js');
  const config = readApiConfig(env);
  assert(config.auth?.localHttp && config.database.host === '127.0.0.1');
  const admin = await localAdmin(realm);
  const result = await admin('/elearn/users?email=local-student%40example.invalid&exact=true');
  assert.equal(result.status, 200);
  const [user] = await result.json();
  const required = await admin('/elearn/users/' + user.id, 'PUT', {
    requiredActions: ['CONFIGURE_TOTP'],
  });
  assert.equal(required.status, 204);
  const db = createDatabase(config.database, assert.fail);
  try {
    const account = await db
      .selectFrom('users')
      .select('id')
      .where('issuer', '=', config.auth.issuer)
      .where('subject', '=', user.id)
      .executeTakeFirstOrThrow();
    const sessions = db
      .selectFrom('auth_session_credentials as c')
      .innerJoin('app_sessions as s', 's.token_hash', 'c.token_hash')
      .where('s.user_id', '=', account.id)
      .select(['c.mfa', 's.revoked_at'])
      .orderBy('c.created_at', 'desc');
    const before = await sessions.execute();
    assert(before.filter((row) => row.revoked_at).length >= 2);
    assert(before.every((row) => !row.mfa));
    await db.insertInto('user_roles').values({ user_id: account.id, role_code: 'ADMIN' }).execute();
    runBrowser();
    const latest = await sessions.executeTakeFirstOrThrow();
    assert.equal(latest.mfa, true);
    assert.equal(latest.revoked_at, null);
    process.stdout.write('Verified administrator MFA in the latest active session.\n');
  } finally {
    await db.destroy();
  }
}

export async function verifyLockedRecovery(env, subject, runBrowser) {
  const { createDatabase } = await import('../packages/persistence/dist/index.js');
  const { readApiConfig } = await import('../apps/api/dist/config.js');
  const config = readApiConfig(env);
  assert(config.auth?.localHttp && config.database.host === '127.0.0.1');
  assert(env.REGISTRATION_EMAIL.endsWith('@example.invalid'));
  const db = createDatabase(config.database, assert.fail);
  try {
    const account = await db
      .updateTable('users')
      .set({ status: 'LOCKED' })
      .where('issuer', '=', config.auth.issuer)
      .where('subject', '=', subject)
      .where('email', '=', env.REGISTRATION_EMAIL)
      .where('status', '=', 'ACTIVE')
      .returning('id')
      .executeTakeFirstOrThrow();
    runBrowser();
    const user = await db
      .selectFrom('users')
      .select('status')
      .where('id', '=', account.id)
      .executeTakeFirstOrThrow();
    assert.equal(user.status, 'LOCKED');
    process.stdout.write('Verified account remains locked after password recovery.\n');
  } finally {
    await db.destroy();
  }
}
