import { connect } from 'amqplib';
import type { Channel, ChannelModel } from 'amqplib';
import pino from 'pino';
import type { Logger } from 'pino';
import { z } from 'zod';

export function eventLogger(service: string): Logger {
  return pino({ base: { service }, timestamp: pino.stdTimeFunctions.isoTime });
}

function configuration(env: NodeJS.ProcessEnv) {
  const local = ['development', 'test'].includes(env['NODE_ENV'] ?? '');
  const schema = z.object({
    protocol: z.enum(['amqp', 'amqps']),
    hostname: z.string().min(1),
    port: z.coerce.number().int().min(1).max(65535),
    username: z.string().min(1),
    password: z.string().min(1),
    vhost: z.string().min(1),
  });
  const result = schema.safeParse(
    local
      ? {
          protocol: 'amqp',
          hostname: '127.0.0.1',
          port: env['LOCAL_RABBITMQ_PORT'] ?? 5672,
          username: 'elearn_app',
          password: env['LOCAL_RABBITMQ_PASSWORD'],
          vhost: '/elearn',
        }
      : {
          protocol: 'amqps',
          hostname: env['RABBITMQ_HOST'],
          port: env['RABBITMQ_PORT'] ?? 5671,
          username: env['RABBITMQ_USER'],
          password: env['RABBITMQ_PASSWORD'],
          vhost: env['RABBITMQ_VHOST'],
        },
  );
  if (!result.success) throw new Error('Invalid RabbitMQ configuration');
  return result.data;
}

export class Broker {
  private pending: Promise<ChannelModel> | undefined;
  private readonly options: ReturnType<typeof configuration>;
  readonly log: Logger;
  constructor(env: NodeJS.ProcessEnv, log: Logger) {
    this.options = configuration(env);
    this.log = log;
  }
  private async open(): Promise<ChannelModel> {
    const connection = await connect(
      { ...this.options, heartbeat: 10 },
      { timeout: 5000, keepAlive: true },
    );
    connection.on('error', () => this.log.warn({ event: 'broker.error' }));
    connection.on('blocked', () => this.log.warn({ event: 'broker.blocked' }));
    connection.once('close', () => {
      this.pending = undefined;
    });
    return connection;
  }
  async connection(): Promise<ChannelModel> {
    this.pending ??= this.open().catch(() => {
      this.pending = undefined;
      throw new Error('RabbitMQ unavailable');
    });
    return this.pending;
  }
  async channel(): Promise<Channel> {
    const channel = await (await this.connection()).createChannel();
    channel.on('error', () => this.log.warn({ event: 'broker.channel_error' }));
    return channel;
  }
  async close(): Promise<void> {
    if (this.pending)
      await this.pending
        .then((connection) => connection.close())
        .catch(() => this.log.warn({ event: 'broker.close_failed' }));
  }
}
