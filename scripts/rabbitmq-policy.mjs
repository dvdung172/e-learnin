import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export function applyPolicy(container) {
  const policy = JSON.parse(
    readFileSync(new URL('../infra/rabbitmq/dispatch-policy.json', import.meta.url), 'utf8'),
  );
  const target = container ? ['exec', container] : ['compose', 'exec', '-T', 'rabbitmq'];
  execFileSync(
    'docker',
    [
      ...target,
      'rabbitmqctl',
      'set_policy',
      '--vhost',
      '/elearn',
      '--apply-to',
      'quorum_queues',
      'elearn-dispatch',
      '^video[.]transcode[.]v1$',
      JSON.stringify(policy),
    ],
    { stdio: 'inherit', timeout: 30000 },
  );
}
if (import.meta.main) applyPolicy();
