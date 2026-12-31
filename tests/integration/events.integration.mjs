import { testLimits, checkCancellation } from './limits.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startBroker, take } from './broker.mjs';
import { source, worker, exhaustedAttempts } from './source.mjs';
import { createDatabase } from '../../packages/persistence/dist/index.js';
import { startPostgres } from '../../packages/persistence/test/postgres-fixture.mjs';
import { migrateDatabase } from '../../packages/persistence/src/migrations.ts';
import { publish, queues, setup } from '../../packages/messaging/dist/index.js';
import {
  claimCommand,
  recordVerifiedSource,
  relayOne,
  quarantineExhausted,
} from '../../apps/background/dist/index.js';
import { consumeOne } from '../../apps/media-job/dist/index.js';

async function fixture(t) {
  let admin, db;
  t.after(async () => {
    await Promise.all([db?.destroy(), admin?.destroy()]);
  });
  const { appConfig, adminConfig } = await startPostgres(t);
  admin = createDatabase(adminConfig, assert.fail);
  db = createDatabase(appConfig, assert.fail);

  await migrateDatabase(admin);
  const { broker, consumer, log } = await startBroker(t);
  const channel = await broker.channel();
  const send = (command) => publish(broker, command);
  const relay = () => relayOne(db, send, log);
  return { db, broker, consumer, channel, send, relay, log };
}

async function verifySource(t, db) {
  const event = await source(db);
  await t.test('rejects mismatched size, version and secrets before scheduling', async () => {
    for (const extra of [
      { fileSize: 100 },
      { eventVersion: 2 },
      { token: 'invalid' },
      { objectKey: 'https://example.invalid' },
    ]) {
      await assert.rejects(async () => recordVerifiedSource(db, { ...event, ...extra }));
    }
    assert.deepEqual(await db.selectFrom('outbox').select('id').execute(), []);
  });
  await t.test('rolls back inbox and state on a command creation conflict', async () => {
    const blocked = await source(db);
    await db
      .insertInto('video_processing_jobs')
      .values({ video_id: blocked.videoId, profile_version: blocked.profileVersion })
      .execute();
    await assert.rejects(recordVerifiedSource(db, blocked), { code: '23505' });
    assert.equal(
      (
        await db
          .selectFrom('videos')
          .select('state')
          .where('id', '=', blocked.videoId)
          .executeTakeFirstOrThrow()
      ).state,
      'UPLOADING',
    );
    assert.deepEqual(await db.selectFrom('inbox').select('source').execute(), []);
  });
  const [first, again] = await Promise.all([
    recordVerifiedSource(db, event),
    recordVerifiedSource(db, { ...event, eventId: randomUUID() }),
  ]);
  assert.deepEqual(first, again);
  assert.equal((await db.selectFrom('outbox').select('id').execute()).length, 1);
  return first;
}

async function delivery(t, ctx, command) {
  const { db, channel, broker, relay, send, log } = ctx;
  const outbox = () =>
    db
      .selectFrom('outbox')
      .select(['sent_at', 'tries', 'last_error', 'payload'])
      .where('command_id', '=', command.commandId)
      .executeTakeFirstOrThrow();
  const due = () =>
    db
      .updateTable('outbox')
      .set({ available_at: new Date(0) })
      .where('command_id', '=', command.commandId)
      .execute();
  await t.test('mandatory return wins over positive publisher confirm', async () => {
    await channel.unbindQueue(queues.work, 'video.work', 'transcode.v1');
    assert.equal(await relay(), 'RETURNED');
    assert.equal((await outbox()).sent_at, null);
    assert.equal(await relay(), 'EMPTY');
    await setup(broker);
  });
  await t.test(
    'lost confirm and competing relay preserve IDs and avoid double reservation',
    async () => {
      await due();
      const lost = async (data) => {
        assert.equal(await relay(), 'EMPTY');
        assert.equal(await send(data), 'CONFIRMED');
        throw new Error('Simulated missing response');
      };
      assert.equal(await relayOne(db, lost, log), 'UNKNOWN');
      const row = await outbox();
      assert.equal(row.sent_at, null);
      assert.deepEqual(row.payload, command);
      await due();
    },
  );
}

async function handoff(t, ctx, command) {
  const { db, consumer, relay, channel } = ctx;
  const first = worker();
  await t.test(
    'claim before confirm, lost claim response and retry by original owner',
    async () => {
      let count = 0;
      const result = await consumeOne(consumer, async (data) => {
        const saved = await claimCommand(db, data, first);
        if (++count === 1) throw new Error('Lost claim response');
        return saved;
      });
      assert.equal(result.claim.decision, 'ACCEPTED');
      assert.equal(count, 2);
      assert.equal(await relay(), 'CONFIRMED');
      const history = await db
        .selectFrom('video_history')
        .select('to_state')
        .where('video_id', '=', command.videoId)
        .orderBy('id')
        .execute();
      assert.deepEqual(
        history.map((row) => row.to_state),
        ['UPLOADED', 'QUEUED', 'PROCESSING'],
      );
    },
  );
  await t.test('redelivery to a second owner does not run another attempt', async () => {
    const result = await consumeOne(consumer, (data) => claimCommand(db, data, worker()));
    assert.equal(result.claim.decision, 'DUPLICATE');
    assert.equal(
      (await db.selectFrom('video_processing_attempts').select('job_id').execute()).length,
      1,
    );
    assert.equal((await channel.checkQueue(queues.work)).messageCount, 0);
    assert.equal(await consumeOne(consumer, assert.fail, 100), 'EMPTY');
  });
}

async function checkIsolation(t, ctx, command) {
  const { db, channel, consumer, send, relay } = ctx;
  await t.test('invalid command is dead-lettered before claim', async () => {
    channel.sendToQueue(queues.work, Buffer.from('{}'), {
      persistent: true,
      contentType: 'application/json',
    });
    assert.equal(await consumeOne(consumer, assert.fail), 'REJECTED');
    assert.equal((await take(channel, queues.dispatch)).content.toString(), '{}');
  });
  await t.test('unknown claim leaves delivery unacked for a later consumer', async () => {
    await send(command);
    assert.equal(await consumeOne(consumer, async () => ({ decision: 'UNKNOWN' })), 'UNRESOLVED');
    const next = await consumeOne(consumer, (data) => claimCommand(db, data, worker()), 12000);
    assert.equal(next.claim.decision, 'DUPLICATE');
  });
  await t.test(
    'exhausted execution creates one case and routes separately from dispatch errors',
    async () => {
      const target = await exhaustedAttempts(db, command);
      assert.equal((await claimCommand(db, command, worker())).decision, 'OBSOLETE');
      const cases = await Promise.all([
        quarantineExhausted(db, target),
        quarantineExhausted(db, target),
      ]);
      assert.equal(cases[0], cases[1]);
      assert.equal(await relay(), 'CONFIRMED');
      const message = await take(channel, queues.processing);
      assert.equal(JSON.parse(message.content).caseId, cases[0]);
      assert.equal(message.properties.correlationId, command.correlationId);
      assert.equal(await relay(), 'EMPTY');
    },
  );
}

async function testRecovery(t, ctx) {
  const { db, send, relay, consumer, broker, log } = ctx;
  const command = await recordVerifiedSource(db, await source(db));
  await t.test(
    'expired relay lease cannot finalize and cannot consume unrelated outbox rows',
    async () => {
      await db
        .insertInto('outbox')
        .values({
          topic: 'identity.sso-logout.v1',
          dedupe_key: randomUUID(),
          payload: {},
          correlation_id: randomUUID(),
        })
        .execute();
      const slow = async () => {
        await db
          .updateTable('outbox')
          .set({ locked_until: new Date(0) })
          .where('command_id', '=', command.commandId)
          .execute();
        return 'CONFIRMED';
      };
      assert.equal(await relayOne(db, slow, log), 'STALE');
      assert.equal(await relay(), 'CONFIRMED');
      assert.equal(await relay(), 'EMPTY');
    },
  );
  await t.test(
    'broker reconnects, consumes only one delivery and rejects expired ownership',
    async () => {
      await broker.close();
      assert.equal(await send(command), 'CONFIRMED');
      const channelForCheck = await broker.channel();
      const owner = worker();
      const received = await consumeOne(consumer, (data) => claimCommand(db, data, owner));
      assert.equal(received.claim.decision, 'ACCEPTED');
      assert.equal(
        (await take(channelForCheck, queues.work)).properties.messageId,
        command.commandId,
      );
      await db
        .updateTable('video_processing_attempts')
        .set({ lease_until: new Date(0) })
        .where('job_id', '=', command.jobId)
        .execute();
      await assert.rejects(claimCommand(db, command, owner), /RECONCILING/);
    },
  );
}
await test('video dispatch on RabbitMQ and PostgreSQL', { timeout: 180000 }, async (t) => {
  const ctx = await fixture(t);
  const command = await verifySource(t, ctx.db);
  await delivery(t, ctx, command);
  await handoff(t, ctx, command);
  await checkIsolation(t, ctx, command);
  await testRecovery(t, ctx);
  await checkCancellation(t, ctx);
  await testLimits(t, ctx);
});
