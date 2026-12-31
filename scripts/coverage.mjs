import { spawnSync } from 'node:child_process';
import { existsSync, globSync } from 'node:fs';

function report(scope, files, tests) {
  process.stdout.write('\n' + scope + '\n');
  const result = spawnSync(
    process.execPath,
    [
      '--test',
      '--experimental-test-coverage',
      '--test-coverage-include-all',
      ...files.map((file) => '--test-coverage-include=' + file),
      ...tests,
    ],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}

const sources = globSync(['apps/*/src/**/*.ts', 'packages/*/src/**/*.ts'], {
  exclude: ['apps/web/**', '**/*.d.ts', '**/*.test.ts'],
});
const outputs = sources.sort().map((source) => {
  const file = source.replace('/src/', '/dist/').replace(/\.ts$/, '.js');
  if (!existsSync(file)) throw new Error('Missing ' + file + '. Run pnpm build first.');
  return file;
});

process.stdout.write(
  'Advisory V8 baseline for Node tests only. Unloaded files count toward lines, ' +
    'but V8 can show 100% branches when no branches were observed. ' +
    'Excludes Vitest, browser and integration runs.\n',
);
report('Backend and packages (compiled JavaScript)', outputs, [
  'apps/*/test/*.test.mjs',
  'packages/messaging/test/*.test.mjs',
  'packages/persistence/test/*.test.mjs',
]);
report(
  'Frontend logic (TypeScript, excludes TSX)',
  globSync('apps/web/src/**/*.ts', { exclude: ['**/*.d.ts', '**/*.test.ts'] }).sort(),
  ['tests/coverage-web.test.mjs'],
);
