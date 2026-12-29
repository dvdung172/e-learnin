import { notifications } from './notifications.ts';
import { setTimeout as wait } from 'node:timers/promises';
import { createDatabase } from '@elearn/persistence';
import { Broker, eventLogger, publish } from '@elearn/messaging';
import { z } from 'zod';
import { relayOne } from './relay.ts';

const log = eventLogger('background');
const settings = z
  .object({
    NODE_ENV: z.enum(['development', 'test']),
    LOCAL_APP_DB_PASSWORD: z.string().min(1),
    LOCAL_POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  })
  .safeParse(process.env);
if (!settings.success) throw new Error('Missing local relay settings');
const broker = new Broker(process.env, log);
const database = createDatabase(
  {
    host: '127.0.0.1',
    user: 'elearn_app',
    database: 'elearn',
    port: settings.data.LOCAL_POSTGRES_PORT,
    password: settings.data.LOCAL_APP_DB_PASSWORD,
  },
  () => log.error({ event: 'database.error' }),
);

const queue = notifications(process.env, database);
let stopping = false;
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
  await polling;
  queue?.close();
  await broker.close();
  await database.destroy();
}

async function tick(): Promise<void> {
  try {
    const result = await relayOne(database, (data) => publish(broker, data), log);
    if (result !== 'CONFIRMED') await wait(result === 'EMPTY' ? 500 : 2000);
  } catch {
    log.error({ event: 'outbox.relay_failed' });
    await wait(3000);
  }
}
