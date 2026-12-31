import assert from 'node:assert/strict';
import { queues } from '../../packages/messaging/dist/index.js';
import { consumeOne } from '../../apps/media-job/dist/index.js';
import { recordVerifiedSource, relayOne, claimCommand } from '../../apps/background/dist/index.js';
import { source, worker } from './source.mjs';
import { take } from './broker.mjs';

export async function testLimits(t, ctx) {
  const { db, log, relay } = ctx;
  const command = await recordVerifiedSource(db, await source(db));
  await t.test('transport retries stop without marking sent or spending attempts', async () => {
    await db
      .updateTable('outbox')
      .set({ tries: 7 })
      .where('command_id', '=', command.commandId)
      .execute();
    assert.equal(await relayOne(db, async () => 'NACK', log), 'NACK');
    const query = db
      .selectFrom('outbox')
      .select(['tries', 'last_error', 'sent_at', 'available_at'])
      .where('command_id', '=', command.commandId);
    const row = await query.executeTakeFirstOrThrow();
    assert.equal(row.tries, 8);
    assert.equal(row.sent_at, null);
    assert.equal(row.last_error, 'NACK');
    assert(row.available_at > new Date());
    await db
      .updateTable('outbox')
      .set({ available_at: new Date(0) })
      .where('command_id', '=', command.commandId)
      .execute();
    assert.equal(await relay(), 'EMPTY');
    assert.deepEqual(
      await db
        .selectFrom('video_processing_attempts')
        .select('job_id')
        .where('job_id', '=', command.jobId)
        .execute(),
      [],
    );
  });
  await redeliveryLimit(t, ctx, command);
}

async function redeliveryLimit(t, { send, broker, consumer }, command) {
  await t.test('unresolved redeliveries stop at broker limit and reach dispatch DLQ', async () => {
    assert.equal(await send(command), 'CONFIRMED');
    const channel = await broker.channel();
    for (let count = 0; count < 6; count++) {
      const result = await consumeOne(
        consumer,
        async () => {
          throw new Error('Unavailable');
        },
        12000,
      );
      assert.equal(result, 'UNRESOLVED');
    }
    const dead = await take(channel, queues.dispatch);
    assert.equal(dead.properties.messageId, command.commandId);
    assert.equal(dead.properties.headers['x-death'][0].reason, 'delivery_limit');
  });
}

export async function checkCancellation(t, { db, relay, consumer }) {
  await t.test('cancelled jobs are acknowledged without a new attempt', async () => {
    const command = await recordVerifiedSource(db, await source(db));
    await db
      .updateTable('videos')
      .set({ state: 'CANCELLED' })
      .where('id', '=', command.videoId)
      .execute();
    assert.equal(await relay(), 'CONFIRMED');
    const result = await consumeOne(consumer, (data) => claimCommand(db, data, worker()));
    assert.equal(result.claim.decision, 'CANCELLED');
    assert.deepEqual(
      await db
        .selectFrom('video_processing_attempts')
        .select('job_id')
        .where('job_id', '=', command.jobId)
        .execute(),
      [],
    );
  });
}
