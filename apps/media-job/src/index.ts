import { decision, transcode } from '@elearn/contracts';
import type { Command, Decision } from '@elearn/contracts';
import { queues } from '@elearn/messaging';
import type { Broker } from '@elearn/messaging';
import type { Channel, ConsumeMessage } from 'amqplib';
import type { Logger } from 'pino';

type Claim = (command: Command, signal: AbortSignal) => Promise<unknown>;
type Result = { command: Command; claim: Decision } | 'EMPTY' | 'REJECTED' | 'UNRESOLVED';
const claimBudgetMs = 10000;
const maxBytes = 4096;

function decode(message: ConsumeMessage): Command | null {
  if (message.content.length > maxBytes || message.properties.contentType !== 'application/json')
    return null;
  try {
    const command = transcode.parse(JSON.parse(message.content.toString('utf8')));
    if (
      message.properties.messageId !== command.commandId ||
      message.properties.correlationId !== command.correlationId
    )
      return null;
    return command;
  } catch {
    return null;
  }
}

async function first(channel: Channel, waitMs: number): Promise<ConsumeMessage | null> {
  await channel.prefetch(1);
  const delivery = Promise.withResolvers<ConsumeMessage | null>();
  channel.once('close', () => delivery.resolve(null));
  const { consumerTag } = await channel.consume(
    queues.work,
    (message) => delivery.resolve(message),
    { noAck: false },
  );
  const timer = setTimeout(() => delivery.resolve(null), waitMs);
  try {
    const message = await delivery.promise;
    await channel.cancel(consumerTag);
    return message;
  } finally {
    clearTimeout(timer);
  }
}

async function reconcile(claim: Claim, command: Command, log: Logger): Promise<Decision | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeout = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      controller.abort();
      timeout.reject(new Error('Claim timeout'));
    }, claimBudgetMs);
    try {
      const response = await Promise.race([claim(command, controller.signal), timeout.promise]);
      return decision.parse(response);
    } catch {
      log.warn({
        event: 'claim.uncertain',
        attempt,
        commandId: command.commandId,
        correlationId: command.correlationId,
      });
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function consumeOne(broker: Broker, claim: Claim, waitMs = 5000): Promise<Result> {
  const channel = await broker.channel();
  try {
    const delivery = await first(channel, waitMs);
    if (!delivery) return 'EMPTY';
    const command = decode(delivery);
    if (!command) {
      channel.reject(delivery, false);
      broker.log.warn({ event: 'delivery.invalid' });
      return 'REJECTED';
    }
    const result = await reconcile(claim, command, broker.log);
    if (!result) return 'UNRESOLVED';
    channel.ack(delivery);
    broker.log.info({
      event: 'delivery.ack',
      correlationId: command.correlationId,
      commandId: command.commandId,
      jobId: command.jobId,
      decision: result.decision,
    });
    return { command, claim: result };
  } finally {
    await channel.close().catch(() => broker.log.warn({ event: 'delivery.channel_closed' }));
  }
}
