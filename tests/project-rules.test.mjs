import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
const commentCheck = resolve('packages/quality/src/check-comments.ts');

function fixture(t, name, source) {
  const cwd = mkdtempSync(join(tmpdir(), 'elearn-rules-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = join(cwd, name);
  writeFileSync(file, source);
  return { cwd, file };
}

await test('rejects line, block, JSX and suppression comments', (t) => {
  for (const [name, source] of [
    ['sample.ts', '// note'],
    ['sample.js', '/** header */'],
    ['sample.mjs', '/* oxlint-disable */'],
    ['sample.jsx', 'const view = <div>{/* note */}</div>'],
    ['sample.yaml', 'host: example.org # note'],
  ]) {
    const { file } = fixture(t, name, source);
    const result = spawnSync(process.execPath, [commentCheck, file], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /CODE-008/);
  }
});

await test('accepts URL, string, regex and shebang syntax', (t) => {
  const source = [
    '#!/usr/bin/env node',
    "export const values = ['https://example.org', '/* value */', /\\/\\//];",
  ].join('\n');
  const { file } = fixture(t, 'sample.mjs', source);
  const result = spawnSync(process.execPath, [commentCheck, file], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

await test('enforces typed lint on TypeScript sources', (t) => {
  const { cwd, file } = fixture(
    t,
    'sample.ts',
    'export const value: any = 0; Promise.resolve(value);',
  );
  writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
  const result = spawnSync('oxlint', ['-c', resolve('.oxlintrc.json'), file], {
    cwd,
    encoding: 'utf8',
  });
  const diagnostics = result.stdout + result.stderr;
  assert.equal(result.status, 1, diagnostics);
  assert.match(diagnostics, /no-explicit-any/);
  assert.match(diagnostics, /no-floating-promises/);
});

await test('rejects imports across applications and from media into persistence', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'elearn-imports-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const dir of ['apps/api', 'apps/media-job', 'packages/persistence']) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  writeFileSync(join(cwd, 'apps/api/entry.js'), 'export const api = 1;');
  writeFileSync(join(cwd, 'packages/persistence/db.js'), 'export const db = 1;');
  writeFileSync(
    join(cwd, 'apps/media-job/run.js'),
    "import '../api/entry.js'; export * from '../../packages/persistence/db.js';",
  );
  const result = spawnSync(
    'depcruise',
    ['--config', resolve('.dependency-cruiser.cjs'), 'apps', 'packages'],
    { cwd, encoding: 'utf8' },
  );
  const report = result.stdout + result.stderr;
  assert.equal(result.status, 2, report);
  assert.match(report, /isolate-media-job/);
  assert.match(report, /no-database-outside-backend/);
});
