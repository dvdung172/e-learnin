import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { confirm, Broker, eventLogger } from '../dist/index.js';

const message = {
  commandType: 'video.transcode.requested',
  commandVersion: 1,
  commandId: randomUUID(),
  jobId: randomUUID(),
  videoId: randomUUID(),
  generation: 1,
  correlationId: randomUUID(),
  causationId: randomUUID(),
  profileVersion: 'hls-r1-v1',
  createdAt: new Date().toISOString(),
};

function channel(reply) {
  const transport = new EventEmitter();
  transport.publish = (...args) => {
    const [exchange, key, bytes, options, callback] = args;
    assert.equal(exchange, 'video.work');
    assert.equal(key, 'transcode.v1');
    assert.deepEqual(JSON.parse(bytes), message);
    assert.equal(options.persistent, true);
    assert.equal(options.mandatory, true);
    assert.equal(options.messageId, message.commandId);
    assert.equal(options.correlationId, message.correlationId);
    queueMicrotask(() => reply(transport, callback));
    return false;
  };
  return transport;
}

await test('backpressure still waits for positive confirm', async () => {
  assert.equal(
    await confirm(
      channel((_, done) => done(null)),
      message,
    ),
    'CONFIRMED',
  );
});
await test('negative confirm does not mark a message sent', async () => {
  assert.equal(
    await confirm(
      channel((_, done) => done(new Error('nack'))),
      message,
    ),
    'NACK',
  );
});
await test('returned delivery wins over positive confirm', async () => {
  assert.equal(
    await confirm(
      channel((transport, done) => {
        transport.emit('return');
        done(null);
      }),
      message,
    ),
    'RETURNED',
  );
});
await test('lost channel, broker error and missing confirm keep the operation uncertain', async () => {
  for (const event of ['close', 'error', 'silent']) {
    const transport = new EventEmitter();
    transport.publish = () => transport.emit(event);
    assert.equal(await confirm(transport, message, 10), 'UNKNOWN');
  }
});
await test('invalid version and extra message fields never reach the wire', () => {
  let published = false;
  const transport = {
    publish() {
      published = true;
    },
  };
  for (const invalid of [
    { commandVersion: 2 },
    { generation: 0 },
    { url: 'https://example.invalid' },
    { token: 'invalid' },
  ]) {
    assert.throws(() => confirm(transport, { ...message, ...invalid }));
  }
  assert.equal(published, false);
});
await test('production cannot fall back to local plaintext settings', () => {
  assert.throws(
    () =>
      new Broker(
        { NODE_ENV: 'production', LOCAL_RABBITMQ_PASSWORD: randomUUID() },
        eventLogger('test'),
      ),
    /Invalid RabbitMQ/,
  );
});
