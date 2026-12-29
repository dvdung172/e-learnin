import { transcode, processingFailure } from '@elearn/contracts';
import type { Dispatch } from '@elearn/contracts';
import type { ConfirmChannel } from 'amqplib';
import type { Broker } from './connection.ts';

export { Broker, eventLogger } from './connection.ts';

export const queues = {
  work: 'video.transcode.v1',
  dispatch: 'video.dispatch.dlq',
  processing: 'video.processing.dlq',
};
const routes = {
  work: { exchange: 'video.work', key: 'transcode.v1' },
  dispatch: { exchange: 'video.dead', key: 'dispatch' },
  processing: { exchange: 'video.dead', key: 'processing' },
};

export async function setup(broker: Broker): Promise<void> {
  const channel = await broker.channel();
  try {
    for (const exchange of ['video.work', 'video.dead'])
      await channel.assertExchange(exchange, 'direct', { durable: true });
    for (const name of ['dispatch', 'processing', 'work'] as const) {
      const { exchange, key } = routes[name];
      await channel.assertQueue(queues[name], {
        durable: true,
        arguments: { 'x-queue-type': 'quorum' },
      });
      await channel.bindQueue(queues[name], exchange, key);
    }
  } finally {
    await channel.close();
  }
}

export type Outcome = 'CONFIRMED' | 'RETURNED' | 'NACK' | 'UNKNOWN';

export function confirm(
  channel: ConfirmChannel,
  data: Dispatch,
  timeoutMs = 5000,
): Promise<Outcome> {
  const command = 'commandId' in data;
  const message = command ? transcode.parse(data) : processingFailure.parse(data);
  const { exchange, key } = command ? routes.work : routes.processing;
  const messageId = 'commandId' in message ? message.commandId : message.eventId;
  return new Promise<Outcome>((resolve) => {
    const timer = setTimeout(() => resolve('UNKNOWN'), timeoutMs);
    function finish(result: Outcome): void {
      clearTimeout(timer);
      resolve(result);
    }
    channel.once('return', () => finish('RETURNED'));
    channel.once('close', () => finish('UNKNOWN'));
    channel.once('error', () => finish('UNKNOWN'));
    try {
      channel.publish(
        exchange,
        key,
        Buffer.from(JSON.stringify(message)),
        {
          mandatory: true,
          persistent: true,
          contentType: 'application/json',
          messageId,
          correlationId: message.correlationId,
        },
        (error: unknown) => finish(error ? 'NACK' : 'CONFIRMED'),
      );
    } catch {
      finish('UNKNOWN');
    }
  });
}

export async function publish(broker: Broker, data: Dispatch): Promise<Outcome> {
  const channel = await (await broker.connection()).createConfirmChannel();
  try {
    return await confirm(channel, data);
  } finally {
    await channel
      .close()
      .catch(() =>
        broker.log.warn({ event: 'publish.channel_closed', correlationId: data.correlationId }),
      );
  }
}
