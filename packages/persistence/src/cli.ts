import type { Kysely } from 'kysely';
import type { DB } from './index.ts';
import { openLocalDatabase } from './local-database.ts';
import { createMigrator, migrateDatabase } from './migrations.ts';
import { seedLocalDatabase } from './seed.ts';

async function showStatus(db: Kysely<DB>): Promise<void> {
  const migrations = await createMigrator(db).getMigrations();
  for (const { name, executedAt } of migrations) {
    process.stdout.write(name + '  ' + (executedAt?.toISOString() ?? 'pending') + '\n');
  }
}

async function run(action: string | undefined): Promise<void> {
  if (action !== 'migrate' && action !== 'status' && action !== 'seed') {
    throw new Error('Expected migrate, status or seed.');
  }

  const db = openLocalDatabase(action === 'seed' ? 'elearn_app' : 'postgres');
  try {
    if (action === 'status') return await showStatus(db);
    if (action === 'seed') {
      await seedLocalDatabase(db);
      process.stdout.write('Local seed is ready.\n');
      return;
    }
    const applied = await migrateDatabase(db);
    process.stdout.write(applied.length ? applied.join('\n') + '\n' : 'Schema is up to date.\n');
  } finally {
    await db.destroy();
  }
}

try {
  await run(process.argv[2]);
} catch (error) {
  const state = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const detail = state ? ' (' + state + ')' : error instanceof Error ? ': ' + error.message : '';
  process.stderr.write('Database command failed' + detail + '\n');
  process.exitCode = 1;
}
