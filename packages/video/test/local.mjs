import { createConnection } from 'node:net';
import { CreateBucketCommand } from '@aws-sdk/client-s3';
import { Storage, storageConfig } from '../dist/index.js';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

function docker(args, env = process.env) {
  return execFileSync('docker', args, { encoding: 'utf8', env, timeout: 180000 }).trim();
}
export async function objects(t, origin) {
  const key = randomBytes(10).toString('hex');
  const secret = randomBytes(24).toString('hex');
  const container = docker(
    [
      'run',
      '--rm',
      '-d',
      '-p',
      '127.0.0.1::9000',
      '-e',
      'RUSTFS_ACCESS_KEY',
      '-e',
      'RUSTFS_SECRET_KEY',
      '-e',
      'RUSTFS_CORS_ALLOWED_ORIGINS=' + origin,
      'rustfs/rustfs:1.0.0-alpha.85',
      '/data',
    ],
    { ...process.env, RUSTFS_ACCESS_KEY: key, RUSTFS_SECRET_KEY: secret },
  );
  t.after(() => {
    docker(['stop', container]);
  });
  const port = docker(['port', container, '9000/tcp']).split(':').at(-1);
  const env = {
    NODE_ENV: 'test',
    R2_ENDPOINT: 'http://127.0.0.1:' + port,
    R2_SOURCE_BUCKET: 'elearn-source',
    R2_OUTPUT_BUCKET: 'elearn-output',
    R2_ACCESS_KEY_ID: key,
    R2_SECRET_ACCESS_KEY: secret,
  };
  const store = new Storage(storageConfig(env));
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(env.R2_ENDPOINT + '/health/ready', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (ok) break;
    await wait(500);
  }
  for (const Bucket of [store.source, store.output])
    await store.client.send(new CreateBucketCommand({ Bucket }));
  return { env, store };
}
export async function scanner(t) {
  const id = docker([
    'run',
    '--rm',
    '-d',
    '--memory=3g',
    '--platform',
    'linux/amd64',
    '-p',
    '127.0.0.1::3310',
    '-v',
    'elearn-task8-clamdb:/var/lib/clamav',
    '--entrypoint',
    'sh',
    'clamav/clamav:1.5.1',
    '-c',
    'freshclam --stdout && exec clamd --foreground',
  ]);
  t.after(() => {
    docker(['stop', id]);
  });
  const port = docker(['port', id, '3310/tcp']).split(':').at(-1);
  for (let i = 0; i < 90; i++) {
    if (await ready(port)) return port;
    await wait(1000);
  }
  throw new Error('Scanner not ready');
}
function ready(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port: Number(port) }, () =>
      socket.write('zPING\0'),
    );
    socket.setTimeout(1000, () => socket.destroy());
    socket.on('data', (data) => {
      resolve(data.toString().startsWith('PONG'));
      socket.destroy();
    });
    socket.on('error', () => resolve(false));
    socket.on('close', () => resolve(false));
  });
}
