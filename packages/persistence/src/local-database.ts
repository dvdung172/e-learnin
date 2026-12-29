import type { Kysely } from 'kysely';
import { createDatabase } from './index.ts';
import type { DB } from './index.ts';

type LocalRole = 'postgres' | 'elearn_app';

export function openLocalDatabase(role: LocalRole): Kysely<DB> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('Database commands are restricted to local development.');
  }

  const key = role === 'postgres' ? 'LOCAL_POSTGRES_ADMIN_PASSWORD' : 'LOCAL_APP_DB_PASSWORD';
  const password = process.env[key];
  const port = Number(process.env['LOCAL_POSTGRES_PORT'] ?? '5432');
  if (!password) throw new Error('Missing local database setting ' + key);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('LOCAL_POSTGRES_PORT must be an integer between 1 and 65535.');
  }

  return createDatabase(
    {
      host: '127.0.0.1',
      port,
      user: role,
      database: 'elearn',
      password,
      options: '-c timezone=UTC',
    },
    () => process.stderr.write('Local PostgreSQL idle connection failed.\n'),
  );
}
