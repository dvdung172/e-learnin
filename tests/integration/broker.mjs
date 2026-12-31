import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { Broker, eventLogger, setup } from '../../packages/messaging/dist/index.js';
import { applyPolicy } from '../../scripts/rabbitmq-policy.mjs';

function docker(args, env = process.env) {
  return execFileSync('docker', args, { env, encoding: 'utf8', timeout: 120000 }).trim();
}

export async function startBroker(t) {
  const password = randomBytes(24).toString('hex');
  const container = docker(
    [
      'run',
      '--detach',
      '--rm',
      '--publish',
      '127.0.0.1::5672',
      '--env',
      'RABBITMQ_DEFAULT_PASS',
      '--env',
      'RABBITMQ_DEFAULT_USER=elearn_app',
      '--env',
      'RABBITMQ_DEFAULT_VHOST=/elearn',
      'rabbitmq:4.4.2-management',
    ],
    { ...process.env, RABBITMQ_DEFAULT_PASS: password },
  );

  const port = docker(['port', container, '5672/tcp']).split(':').at(-1);
  const env = { NODE_ENV: 'test', LOCAL_RABBITMQ_PORT: port, LOCAL_RABBITMQ_PASSWORD: password };
  const log = eventLogger('test');
  const broker = new Broker(env, log);
  const consumer = new Broker(env, eventLogger('media-job'));
  t.after(async () => {
    try {
      await Promise.all([broker.close(), consumer.close()]);
    } finally {
      docker(['stop', container]);
    }
  });
  for (let count = 0; count < 80; count++) {
    try {
      await broker.connection();
      break;
    } catch {
      await wait(500);
    }
  }
  applyPolicy(container);
  await setup(broker);
  return { broker, consumer, log, env };
}

export async function take(channel, name) {
  for (let i = 0; i < 40; i++) {
    const message = await channel.get(name, { noAck: false });
    if (message) {
      channel.ack(message);
      return message;
    }
    await wait(150);
  }
  throw new Error('Missing delivery for ' + name);
}
