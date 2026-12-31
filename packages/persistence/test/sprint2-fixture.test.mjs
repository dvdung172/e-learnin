import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../src/index.ts';
import { migrateDatabase } from '../src/migrations.ts';
import { startPostgres } from './postgres-fixture.mjs';
import { seedSprint2 } from './sprint2-fixture.mjs';
import { checkSprint2Readiness } from './sprint2-readiness.mjs';

async function checkIdentities(db, ids) {
  assert.deepEqual(await seedSprint2(db), ids);
  const users = await db
    .selectFrom('users')
    .leftJoin('user_roles', 'users.id', 'user_roles.user_id')
    .select(['id', 'role_code', 'status'])
    .orderBy('id')
    .execute();
  assert.deepEqual(
    users.map(({ id, role_code, status }) => [id, role_code, status]),
    [
      [ids.admin1, 'ADMIN', 'ACTIVE'],
      [ids.admin2, 'ADMIN', 'ACTIVE'],
      [ids.instructor1, 'INSTRUCTOR', 'ACTIVE'],
      [ids.instructor2, 'INSTRUCTOR', 'ACTIVE'],
      [ids.student1, 'STUDENT', 'ACTIVE'],
      [ids.student2, 'STUDENT', 'ACTIVE'],
      [ids.locked, 'STUDENT', 'LOCKED'],
    ],
  );
}

async function checkCatalog(db, ids) {
  const courses = await db
    .selectFrom('courses')
    .leftJoin('course_versions as v', 'v.course_id', 'courses.id')
    .leftJoin('course_categories as c', 'c.id', 'v.category_id')
    .leftJoin('lesson_versions as l', 'l.version_id', 'v.id')
    .select(['courses.id', 'owner_id', 'v.state', 'c.id as category', 'l.lesson_id'])
    .where('c.active', '=', true)
    .where('courses.blocked_at', 'is', null)
    .orderBy('courses.id')
    .execute();
  assert.deepEqual(
    courses.map(({ id, owner_id, state, category, lesson_id }) => [
      id,
      owner_id,
      state,
      category,
      lesson_id,
    ]),
    [
      [ids.draft1, ids.instructor1, 'DRAFT', ids.category1, null],
      [ids.draft2, ids.instructor2, 'DRAFT', ids.category2, null],
      [ids.published, ids.instructor1, 'PUBLISHED', ids.category3, ids.lesson],
    ],
  );
}

await test('Sprint 2 fixtures on disposable PostgreSQL', { timeout: 150_000 }, async (t) => {
  const { adminConfig, appConfig, app } = await startPostgres(t);
  const onPoolError = (error) => t.diagnostic(error.name);
  const migrationDb = createDatabase(adminConfig, onPoolError);
  const db = createDatabase(appConfig, onPoolError);
  t.after(() => Promise.all([migrationDb.destroy(), db.destroy()]));
  await migrateDatabase(migrationDb);

  const ids = await seedSprint2(db);
  await t.test('reuses the same identities and roles on repeat runs', () =>
    checkIdentities(db, ids),
  );

  await t.test('links separate drafts and one published lesson to active categories', () =>
    checkCatalog(db, ids),
  );

  await t.test(
    'refuses to reuse an administrator ID belonging to another subject',
    async (subtest) => {
      const updateSubject = (subject) =>
        db.updateTable('users').set({ subject }).where('id', '=', ids.admin1).execute();
      subtest.after(() => updateSubject('admin1'));
      await updateSubject('other');
      await assert.rejects(seedSprint2(db), /fixture conflict in users/);
      const user = await db
        .selectFrom('users')
        .select('subject')
        .where('id', '=', ids.admin1)
        .executeTakeFirstOrThrow();
      assert.equal(user.subject, 'other');
    },
  );
  await checkSprint2Readiness(t, app, ids);
});
