import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { PoolConfig } from 'pg';
import type { DB } from './schema.generated.ts';

export type { DB } from './schema.generated.ts';

export function createDatabase(
  config: PoolConfig,
  onPoolError: (error: Error) => void,
): Kysely<DB> {
  const pool = new Pool({
    max: 8,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    ...config,
  });
  pool.on('error', onPoolError);
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) }).withSchema('elearn');
}
