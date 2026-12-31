import { readdir, readFile } from 'node:fs/promises';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
import type { Migration } from 'kysely/migration';
import type { DB } from './index.ts';

const directory = new URL('../migrations/', import.meta.url);

async function loadMigrations(): Promise<Record<string, Migration>> {
  const files = (await readdir(directory)).filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file));
  const entries = await Promise.all(
    files.map(async (file): Promise<[string, Migration]> => {
      const statement = await readFile(new URL(file, directory), 'utf8');
      return [
        file.slice(0, -4),
        {
          async up(db): Promise<void> {
            await sql.raw(statement).execute(db);
          },
        },
      ];
    }),
  );
  return Object.fromEntries(entries);
}

export function createMigrator(db: Kysely<DB>): Migrator {
  return new Migrator({
    db: db.withoutPlugins(),
    migrationTableSchema: 'public',
    provider: { getMigrations: loadMigrations },
  });
}

export async function migrateDatabase(db: Kysely<DB>): Promise<string[]> {
  const { error, results } = await createMigrator(db).migrateToLatest();
  if (error) throw error;
  return (results ?? [])
    .filter(({ status }) => status === 'Success')
    .map(({ migrationName }) => migrationName);
}
