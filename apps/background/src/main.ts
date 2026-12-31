import { createServer } from 'node:http';
import { notifications } from './notifications.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { createDatabase } from '@elearn/persistence';
import { Broker, eventLogger, publish } from '@elearn/messaging';
import { z } from 'zod';
import { relayOne } from './relay.ts';

const log = eventLogger('background');
const settings = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    password: z.string().min(1),
    host: z.string().min(1),
    user: z.string().min(1),
    database: z.string().min(1),
    LOCAL_POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  })
  .safeParse(
    process.env['NODE_ENV'] === 'production'
      ? {
          NODE_ENV: 'production',
          host: process.env['PGHOST'],
          user: process.env['PGUSER'],
          database: process.env['PGDATABASE'],
          password: process.env['PGPASSWORD'],
          LOCAL_POSTGRES_PORT: process.env['PGPORT'],
        }
      : {
          ...process.env,
          host: '127.0.0.1',
          user: 'elearn_app',
          database: 'elearn',
          password: process.env['LOCAL_APP_DB_PASSWORD'],
        },
  );
if (!settings.success) throw new Error('Missing local relay settings');
const broker = new Broker(process.env, log);
const database = createDatabase(
  {
    host: settings.data.host,
    user: settings.data.user,
    database: settings.data.database,
    password: settings.data.password,
    port: settings.data.LOCAL_POSTGRES_PORT,
  },
  () => log.error({ event: 'database.error' }),
);

const queue = notifications(process.env, database);
let stopping = false;
let healthyUntil = 0;
const health = createServer((req, res) => {
  const code =
    req.url === '/health/live'
      ? 200
      : req.url === '/health/ready'
        ? Date.now() < healthyUntil && !stopping
          ? 200
          : 503
        : 404;
  res.writeHead(code).end();
});
if (settings.data.NODE_ENV === 'production') health.listen(8080, '0.0.0.0');
function stop(): void {
  stopping = true;
}
const polling = poll();
async function poll(): Promise<void> {
  while (queue && !stopping) {
    try {
      await queue.pull();
    } catch {
      log.warn({ event: 'source.pull_failed' });
    }
    await wait(1500);
  }
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
try {
  while (!stopping) {
    await tick();
  }
} finally {
  health.close();
  await polling;
  queue?.close();
  await broker.close();
  await database.destroy();
}

async function tick(): Promise<void> {
  try {
    await broker.connection();
    const result = await relayOne(database, (data) => publish(broker, data), log);
    healthyUntil = Date.now() + 15000;
    if (result !== 'CONFIRMED') await wait(result === 'EMPTY' ? 500 : 2000);
  } catch {
    healthyUntil = 0;
    log.error({ event: 'outbox.relay_failed' });
    await wait(3000);
  }
}
