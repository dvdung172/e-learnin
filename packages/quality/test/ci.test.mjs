import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const source = readFileSync('.github/workflows/ci.yml', 'utf8');
const workflow = parse(source);
const { verify } = workflow.jobs;

await test('PR checks use read-only checkout and immutable action references', () => {
  assert.deepEqual(workflow.on, { pull_request: null, push: { branches: ['main'] } });
  assert.deepEqual(workflow.permissions, { contents: 'read' });
  assert.doesNotMatch(source, /\bsecrets\b|continue-on-error/iu);
  assert.deepEqual(Object.keys(workflow.jobs), ['verify']);
  assert.equal(verify.permissions, undefined);
  assert.equal(verify['runs-on'], 'ubuntu-24.04');
  const actions = verify.steps.filter((step) => step.uses);
  for (const action of actions) assert.match(action.uses, /@[a-f0-9]{40}$/u);
  const checkout = actions.find((step) => step.uses.startsWith('actions/checkout@'));
  assert.equal(checkout.with['persist-credentials'], false);
  assert.equal(checkout.with['fetch-depth'], 0);
});

await test('verification requires all gates in dependency order', () => {
  const commands = verify.steps.filter((step) => step.run && !step.if).map((step) => step.run);
  let position = -1;
  for (const gate of [
    'bash scripts/ci-tools.sh',
    'actionlint .github/workflows/ci.yml',
    'gitleaks git --redact --no-banner',
    'pnpm install --frozen-lockfile',
    'pnpm audit',
    'pnpm check',
    'pnpm coverage',
    'pnpm cluster:check',
    'pnpm db:test',
    'pnpm api:test:db',
    'pnpm events:test',
    'pnpm web:test',
    'pnpm video:test',
    'pnpm ci:auth',
    'pnpm container:build',
    'pnpm ci:images',
  ]) {
    position = commands.indexOf(gate, position + 1);
    assert.notEqual(position, -1, gate);
  }
});
