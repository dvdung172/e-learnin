import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { Broker, setup, eventLogger } from '../../packages/messaging/dist/index.js';
import { applyPolicy } from '../../scripts/rabbitmq-policy.mjs';

const network = 'k3d-elearn-t9';
const random = () => randomBytes(32).toString('hex');
export function run(tool, args, input, env = process.env) {
  const result = spawnSync(tool, args, { env, input, encoding: 'utf8', timeout: 180000 });
  if (result.status !== 0) throw new Error(tool + ' ' + args[0] + ' failed');
  return result.stdout.trim();
}
export function kubectl(...args) {
  return run('kubectl', ['--context', network, '-n', 'elearn', ...args]);
}
const created = [];
export function cleanup() {
  if (created.length) kubectl('delete', 'secret', ...created);
}
function secret(name, stringData) {
  run(
    'kubectl',
    ['--context', network, '-n', 'elearn', 'create', '-f', '-'],
    JSON.stringify({
      kind: 'Secret',
      apiVersion: 'v1',
      metadata: { name: 'elearn-' + name },
      stringData,
    }),
  );
  created.push('elearn-' + name);
}
function certificate() {
  const path = mkdtempSync(join(tmpdir(), 'elearn-tls-'));
  try {
    const key = join(path, 'tls.key');
    const crt = join(path, 'tls.crt');
    run('openssl', [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=t9-processing-api',
      '-addext',
      'subjectAltName=DNS:t9-processing-api',
      '-keyout',
      key,
      '-out',
      crt,
    ]);
    const cert = readFileSync(crt, 'utf8');
    secret('processing-tls', { 'tls.crt': cert, 'tls.key': readFileSync(key, 'utf8') });
    return cert;
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}
function ip(container) {
  return run('docker', [
    'inspect',
    '--format',
    '{{(index .NetworkSettings.Networks "' + network + '").IPAddress}}',
    container,
  ]);
}
const boot = `
set -eu
ip=$(hostname -i | cut -d' ' -f1)
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=broker -addext "subjectAltName=IP:$ip" -keyout /tmp/server.key -out /tmp/server.crt
chown rabbitmq /tmp/server.key
cat > /etc/rabbitmq/conf.d/30-tls.conf <<CONF
listeners.ssl.default = 5671
ssl_options.certfile = /tmp/server.crt
ssl_options.keyfile = /tmp/server.key
ssl_options.cacertfile = /tmp/server.crt
management.tcp.port = 15672
management.ssl.port = 15671
management.ssl.certfile = /tmp/server.crt
management.ssl.keyfile = /tmp/server.key
management.ssl.cacertfile = /tmp/server.crt
CONF
exec docker-entrypoint.sh rabbitmq-server
`;
async function broker(t) {
  const password = random();
  const container = launch(password);
  const port = (number) =>
    run('docker', ['port', container, number + '/tcp'])
      .split(':')
      .at(-1);
  const client = new Broker(
    { NODE_ENV: 'test', LOCAL_RABBITMQ_PORT: port(5672), LOCAL_RABBITMQ_PASSWORD: password },
    eventLogger('smoke'),
  );
  t.after(async () => {
    await client.close();
    run('docker', ['stop', container]);
  });
  for (let i = 0; i < 90; i++) {
    if (await client.connection().catch(() => null)) break;
    await wait(500);
  }
  await setup(client);
  applyPolicy(container);
  const host = ip(container);
  const ca = run('docker', ['exec', container, 'cat', '/tmp/server.crt']) + '\n';
  const url = 'http://127.0.0.1:' + port(15672) + '/api/';
  return provisionUsers({ url, password, host, ca });
}
async function provisionUsers({ url, password, host, ca }) {
  for (let i = 0; i < 30; i++) {
    if (await fetch(url + 'overview', { signal: AbortSignal.timeout(2000) }).catch(() => null))
      break;
    await wait(500);
  }
  async function put(route, body) {
    const response = await fetch(url + route, {
      method: 'PUT',
      headers: {
        authorization: 'Basic ' + Buffer.from('elearn_app:' + password).toString('base64'),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Broker setup failed');
  }
  for (const user of ['metrics', 'consumer', 'publisher']) {
    const pass = random();
    await put('users/' + user, { password: pass, tags: user === 'metrics' ? 'management' : '' });
    await put('permissions/%2Felearn/' + user, {
      configure: '^$',
      read: user === 'publisher' ? '^$' : '^video[.]transcode[.]v1$',
      write: user === 'publisher' ? '^video[.](work|dead)$' : '^$',
    });
    if (user === 'metrics')
      secret('metrics', {
        host: 'https://metrics:' + pass + '@' + host + ':15671',
        tls: 'enable',
        ca,
      });
    else if (user === 'consumer') secret(user, connection(host, user, pass));
    else return { host, ca, publisher: connection(host, user, pass) };
  }
  throw new Error('Missing publisher');
}
function connection(host, user, password) {
  return {
    RABBITMQ_HOST: host,
    RABBITMQ_PORT: '5671',
    RABBITMQ_USER: user,
    RABBITMQ_PASSWORD: password,
    RABBITMQ_VHOST: '/elearn',
  };
}
export async function provision(t, postgres) {
  run('docker', ['network', 'connect', network, postgres.container]);
  const PGHOST = ip(postgres.container);
  const PGPASSWORD = postgres.appConfig.password;
  const db = { PGHOST, PGPASSWORD, PGUSER: 'elearn_app', PGDATABASE: 'elearn' };
  const { host, ca, publisher } = await broker(t);
  secret('trust', { 'ca.crt': certificate() + ca });
  secret('background', { ...db, ...publisher });
  secret('api', { API_DB_HOST: PGHOST, API_DB_PASSWORD: PGPASSWORD });
  secret('processing', {
    ...db,
    R2_ENDPOINT: 'https://' + random() + '.r2.cloudflarestorage.com',
    R2_SOURCE_BUCKET: 'elearn-source',
    R2_OUTPUT_BUCKET: 'elearn-output',
    R2_ACCESS_KEY_ID: random(),
    R2_SECRET_ACCESS_KEY: random(),
  });
  return host;
}

function launch(password) {
  return run(
    'docker',
    [
      'run',
      '-d',
      '--rm',
      '--network',
      network,
      '-p',
      '127.0.0.1::5672',
      '-p',
      '127.0.0.1::15672',
      '-e',
      'RABBITMQ_DEFAULT_USER=elearn_app',
      '-e',
      'RABBITMQ_DEFAULT_VHOST=/elearn',
      '-e',
      'RABBITMQ_DEFAULT_PASS',
      'rabbitmq:4.4.2-management',
      'sh',
      '-c',
      boot,
    ],
    undefined,
    { ...process.env, RABBITMQ_DEFAULT_PASS: password },
  );
}
