import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import { parseSync } from 'oxc-parser';
import { hasYamlComment } from './yaml-comments.ts';

const root = resolve(import.meta.dirname, '../../..');
const javascriptExtensions = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'];
const yamlExtensions = ['.yml', '.yaml'];

function workspaceFiles(): string[] {
  const patterns = [...javascriptExtensions, ...yamlExtensions].map((extension) => '*' + extension);
  const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...patterns],
    { cwd: root, encoding: 'utf8' },
  );
  return [...new Set(files.split('\0').filter(Boolean))]
    .map((path) => resolve(root, path))
    .filter(existsSync);
}

function hasJavaScriptComment(file: string, source: string): boolean {
  const { comments } = parseSync(file, source);
  return comments.some(({ start }) => start !== 0 || !source.startsWith('#!'));
}

const paths = process.argv.slice(2);
for (const file of paths.length ? paths : workspaceFiles()) {
  const name = relative(root, file);
  if (name === 'pnpm-lock.yaml') continue;
  const source = readFileSync(file, 'utf8');
  const hasComment = yamlExtensions.includes(extname(file))
    ? hasYamlComment(source)
    : hasJavaScriptComment(file, source);
  if (hasComment) {
    process.stderr.write(name + ': CODE-008 forbids comments in code.\n');
    process.exitCode = 1;
  }
}
