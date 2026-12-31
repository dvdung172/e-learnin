import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { transformSync } from 'oxc-transform';

const sourceRoot = join(process.cwd(), 'src');
const outputRoot = join(process.cwd(), 'dist');
const decorator = process.argv.includes('--legacy-decorators')
  ? { legacy: true, emitDecoratorMetadata: true }
  : undefined;
const files = globSync('**/*.ts', { cwd: sourceRoot, exclude: ['**/*.d.ts'] }).sort();

for (const file of files) {
  const input = join(sourceRoot, file);
  const output = join(outputRoot, file.replace(/\.ts$/, '.js'));
  const result = transformSync(input, readFileSync(input, 'utf8'), {
    target: 'es2023',
    decorator,
    typescript: { onlyRemoveTypeImports: true, rewriteImportExtensions: 'rewrite' },
  });

  if (result.errors.length > 0) {
    throw new Error(file + ': ' + result.errors.map(({ message }) => message).join('\n'));
  }

  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, result.code);
}
