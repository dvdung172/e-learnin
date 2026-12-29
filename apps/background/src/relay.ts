import { randomUUID } from 'node:crypto';
import { transcode, processingFailure } from '@elearn/contracts';
import type { Dispatch } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import type { Outcome } from '@elearn/messaging';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Logger } from 'pino';
import { queueVideo } from '@elearn/video';

const work = transcode.shape.commandType.value;
const failure = processingFailure.shape.eventType.value;
const maxTries = 8;
type Result = Outcome | 'INVALID';
type Send = (message: Dispatch) => Promise<Outcome>;

async function reserve(db: Kysely<DB>) {
  const token = randomUUID();
  return db.transaction().execute(async (trx) => {
    const row = await trx
      .selectFrom('outbox')
      .select(['id', 'command_id', 'topic', 'payload', 'correlation_id', 'tries', 'dedupe_key'])
      .where('topic', 'in', [work, failure])
      .where('sent_at', 'is', null)
      .where('tries', '<', maxTries)
      .where('available_at', '<=', sql<Date>`clock_timestamp()`)
      .where((eb) =>
        eb.or([
          eb('locked_until', 'is', null),
          eb('locked_until', '<=', sql<Date>`clock_timestamp()`),
        ]),
      )
      .orderBy('available_at')
      .orderBy('id')
      .limit(1)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst();
    if (!row) return;
    await trx
      .updateTable('outbox')
      .set({ lock_token: token, locked_until: sql<Date>`clock_timestamp()+interval '30 seconds'` })
      .where('id', '=', row.id)
      .execute();
    return { ...row, token };
  });
}
type Item = NonNullable<Awaited<ReturnType<typeof reserve>>>;

function decode(row: Item): Dispatch | null {
  if (row.topic === work) {
    const data = transcode.safeParse(row.payload).data;
    if (
      !data ||
      row.command_id !== data.commandId ||
      row.dedupe_key !== data.jobId + ':' + data.generation
    )
      return null;
    return data.correlationId === row.correlation_id ? data : null;
  }
  const data = processingFailure.safeParse(row.payload).data;
  return data &&
    row.command_id === null &&
    row.dedupe_key === data.caseId &&
    row.correlation_id === data.correlationId
    ? data
    : null;
}

async function complete(db: Kysely<DB>, item: Item, data: Dispatch | null, result: Result) {
  const delay = Math.min(300, 2 ** item.tries * 3) * (1 + Math.random());
  return db.transaction().execute(async (trx) => {
    const row = await trx
      .updateTable('outbox')
      .set({
        sent_at: result === 'CONFIRMED' ? sql<Date>`clock_timestamp()` : null,
        last_error: result === 'CONFIRMED' ? null : result,
        tries: result === 'INVALID' ? maxTries : item.tries + 1,
        available_at: sql<Date>`clock_timestamp()+make_interval(secs=>${delay})`,
        locked_until: null,
        lock_token: null,
      })
      .where('id', '=', item.id)
      .where('lock_token', '=', item.token)
      .where('locked_until', '>', sql<Date>`clock_timestamp()`)
      .executeTakeFirst();
    if (!row.numUpdatedRows) return 'STALE';
    if (result === 'CONFIRMED' && data && 'commandId' in data) {
      await queueVideo(trx, data);
      await trx
        .updateTable('processing_commands')
        .set({ confirmed_at: sql<Date>`clock_timestamp()` })
        .where('id', '=', data.commandId)
        .execute();
    }
    return result;
  });
}

export async function relayOne(
  db: Kysely<DB>,
  send: Send,
  log: Logger,
): Promise<Result | 'EMPTY' | 'STALE'> {
  const item = await reserve(db);
  if (!item) return 'EMPTY';
  const data = decode(item);
  const start = performance.now();
  const result = data ? await send(data).catch(() => 'UNKNOWN' as const) : 'INVALID';
  const outcome = await complete(db, item, data, result);
  const fields = {
    event: 'outbox.dispatch',
    correlationId: item.correlation_id,
    commandId: item.command_id,
    outcome,
    attempt: item.tries + 1,
    durationMs: Math.round(performance.now() - start),
  };
  if (outcome === 'CONFIRMED') log.info(fields);
  else if (item.tries + 1 >= maxTries || outcome === 'INVALID') log.error(fields);
  else log.warn(fields);
  return outcome;
}
