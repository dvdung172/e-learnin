import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createDatabase } from '../src/index.ts';
import { generatedFile, generateSchemaTypes } from '../src/generate-schema.mjs';
import { createMigrator, migrateDatabase } from '../src/migrations.ts';
import { seedLocalDatabase } from '../src/seed.ts';
import { startPostgres } from './postgres-fixture.mjs';
import { checkAttemptRace, checkDraftRace } from './transactions.mjs';

async function checkMigrations(t, admin, migrationDb) {
  await t.test('rolls back incomplete DDL after a migration error', async () => {
    await admin.query(`
      CREATE FUNCTION public.test_fail_migration() RETURNS event_trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'forced migration failure'; END; $$;
      CREATE EVENT TRIGGER test_fail_migration ON ddl_command_start
        WHEN TAG IN ('CREATE INDEX') EXECUTE FUNCTION public.test_fail_migration();
    `);
    await assert.rejects(migrateDatabase(migrationDb), { code: 'P0001' });
    const schema = await admin.query("SELECT to_regnamespace('elearn') IS NULL AS missing");
    assert.equal(schema.rows[0].missing, true);
    const status = await createMigrator(migrationDb).getMigrations();
    assert(status.every((migration) => !migration.executedAt));
    await admin.query('ALTER EVENT TRIGGER test_fail_migration DISABLE');
  });

  await t.test('serializes parallel migration commands and reapplies nothing', async () => {
    const attempts = await Promise.all([
      migrateDatabase(migrationDb),
      migrateDatabase(migrationDb),
    ]);
    assert.deepEqual(attempts.flat(), ['0001_phase5', '0002_local_access', '0003_authentication']);
    assert.deepEqual(await migrateDatabase(migrationDb), []);
    const tables = await admin.query("SELECT count(*) FROM pg_tables WHERE schemaname='elearn'");
    assert.equal(tables.rows[0].count, '31');
  });
}

async function checkSqlRegression(app) {
  const sql = await readFile(
    new URL('../../../docs/05-schema-checks.sql', import.meta.url),
    'utf8',
  );
  const client = await app.connect();
  try {
    await client.query(sql);
    const rows = await client.query('SELECT count(*) FROM elearn.users');
    assert.equal(rows.rows[0].count, '0');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function checkPrivileges(admin, app, applicationDb) {
  const roles = await admin.query(
    "SELECT rolcanlogin FROM pg_roles WHERE rolname='elearn_reporting'",
  );
  assert.equal(roles.rows[0].rolcanlogin, false);
  await seedLocalDatabase(applicationDb);
  await seedLocalDatabase(applicationDb);
  const categories = await applicationDb.selectFrom('course_categories').select('slug').execute();
  assert.deepEqual(categories, [{ slug: 'local-demo' }]);
  await assert.rejects(
    applicationDb.transaction().execute(async (trx) => {
      await trx
        .insertInto('course_categories')
        .values({ slug: 'rollback', name: 'Rollback' })
        .execute();
      throw new Error('rollback fixture');
    }),
    /rollback fixture/,
  );
  const retained = await app.query(
    "SELECT slug FROM elearn.course_categories WHERE slug='rollback'",
  );
  assert.deepEqual(retained.rows, []);
  await assert.rejects(app.query('UPDATE elearn.audit_log SET reason=reason WHERE false'), {
    code: '42501',
  });
  await assert.rejects(app.query('DELETE FROM elearn.video_history WHERE false'), {
    code: '42501',
  });
  await assert.rejects(app.query('CREATE TABLE elearn.test_ddl (id integer)'), { code: '42501' });
  const privileges = await admin.query(`
      SELECT has_column_privilege('elearn_reporting', 'elearn.courses', 'id', 'SELECT') AS course_id,
        has_column_privilege('elearn_reporting', 'elearn.users', 'email', 'SELECT') AS email
    `);
  assert.deepEqual(privileges.rows, [{ course_id: true, email: false }]);
}

await test('database foundation on disposable PostgreSQL', { timeout: 150_000 }, async (t) => {
  const { admin, app, adminConfig, appConfig } = await startPostgres(t);
  const onPoolError = (error) => t.diagnostic(error.name);
  const migrationDb = createDatabase(adminConfig, onPoolError);
  const applicationDb = createDatabase(appConfig, onPoolError);
  t.after(() => Promise.all([migrationDb.destroy(), applicationDb.destroy()]));

  await checkMigrations(t, admin, migrationDb);
  await t.test('runs the approved Phase 5 SQL regression checks', () => checkSqlRegression(app));
  await t.test('preserves transaction rollback and application role boundaries', () =>
    checkPrivileges(admin, app, applicationDb),
  );
  await t.test('keeps one working draft through commit and rollback races', () =>
    checkDraftRace(app, admin),
  );
  await t.test('rejects a second active processing attempt after waiting on its peer', () =>
    checkAttemptRace(app, admin),
  );

  await t.test('regenerates the tracked Kysely types from the live schema', async () => {
    assert.equal(await generateSchemaTypes(migrationDb), await readFile(generatedFile, 'utf8'));
  });
});
