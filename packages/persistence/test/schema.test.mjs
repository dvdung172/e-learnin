import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

await test('the initial migration preserves all 29 Phase 5 tables and DDL statements', async () => {
  const original = await readFile(new URL('../../../docs/05-schema.sql', import.meta.url), 'utf8');
  const migration = await readFile(
    new URL('../migrations/0001_phase5.sql', import.meta.url),
    'utf8',
  );
  const statements = original
    .split('\n')
    .filter((line) => !line.startsWith('--') && line !== 'BEGIN;' && line !== 'COMMIT;')
    .join('\n');

  assert.equal(migration, statements);
  assert.equal([...migration.matchAll(/^CREATE TABLE /gm)].length, 29);
});
