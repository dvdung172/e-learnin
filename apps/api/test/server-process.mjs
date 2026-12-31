import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout } from 'node:timers/promises';

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve, reject) =>
    socket.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForServer(child, output) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (output().includes('"event":"api.started"')) return;
    if (child.exitCode !== null) break;
    await setTimeout(50);
  }
  assert.fail('API process did not start.');
}

export async function checkGracefulShutdown(config) {
  const port = await availablePort();
  const child = spawn(process.execPath, ['dist/main.js'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: {
      ...process.env,
      API_HOST: '127.0.0.1',
      API_PORT: String(port),
      API_DB_HOST: '127.0.0.1',
      API_DB_NAME: 'elearn',
      API_DB_USER: 'elearn_app',
      API_DB_PORT: String(config.port),
      API_DB_PASSWORD: config.password,
      API_DOCS_ENABLED: 'false',
      API_LOG_LEVEL: 'info',
    },
  });
  const closed = once(child, 'close');
  const chunks = [];
  child.stdout.setEncoding('utf8').on('data', (chunk) => chunks.push(chunk));
  try {
    await waitForServer(child, () => chunks.join(''));
    const ready = await fetch('http://127.0.0.1:' + port + '/health/ready', {
      signal: AbortSignal.timeout(3500),
    });
    assert.equal(ready.status, 200);
    await ready.json();
    assert(child.kill('SIGTERM'));
    const deadline = AbortSignal.timeout(13_000);
    const [code, signal] = await Promise.race([
      closed,
      once(deadline, 'abort').then(() => {
        throw new Error('API shutdown timed out.');
      }),
    ]);
    assert.equal(code, 0);
    assert.equal(signal, null);
    assert.match(chunks.join(''), /"event":"api.stopped"/);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  }
}
