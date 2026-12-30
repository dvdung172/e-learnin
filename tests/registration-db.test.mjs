import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readApiConfig } from '../apps/api/dist/config.js';
import { createDatabase } from '../packages/persistence/dist/index.js';

await test('one verified Keycloak subject maps to one active student after registration', async (t) => {
  const config = readApiConfig(process.env);
  assert.equal(process.env.NODE_ENV, 'development');
  assert.equal(config.database.host, '127.0.0.1');
  assert(config.auth?.localHttp);
  const email = process.env.REGISTRATION_EMAIL;
  const subject = process.env.REGISTRATION_SUBJECT;
  assert(email?.endsWith('@example.invalid') && subject);
  const db = createDatabase(config.database, (error) => t.diagnostic(error.name));
  t.after(() => db.destroy());
  const rows = await db
    .selectFrom('users')
    .leftJoin('user_roles', 'users.id', 'user_roles.user_id')
    .select(['issuer', 'subject', 'status', 'role_code'])
    .where('email', '=', email)
    .execute();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].issuer, config.auth.issuer);
  assert.ok(rows[0].subject === subject);
  assert.equal(rows[0].status, 'ACTIVE');
  assert.equal(rows[0].role_code, 'STUDENT');
});
