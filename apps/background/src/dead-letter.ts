import { randomUUID } from 'node:crypto';
import { processingFailure } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';
import { z } from 'zod';

const exhausted = z.strictObject({
  jobId: z.uuid(),
  generation: z.int().positive(),
  attemptNo: z.int().positive(),
  videoId: z.uuid(),
});

type Target = z.infer<typeof exhausted>;
type Tx = Transaction<DB>;

async function loadFailure(trx: Tx, target: Target) {
  const video = await trx
    .selectFrom('videos')
    .select(['state', 'profile_version'])
    .where('id', '=', target.videoId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const job = await trx
    .selectFrom('video_processing_jobs')
    .select(['cycle', 'profile_version'])
    .where('id', '=', target.jobId)
    .where('video_id', '=', target.videoId)
    .where('generation', '=', target.generation)
    .where('winning_attempt', 'is', null)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const row = await trx
    .selectFrom('video_processing_attempts as a')
    .innerJoin('processing_commands as c', (join) =>
      join.onRef('a.job_id', '=', 'c.job_id').onRef('a.generation', '=', 'c.generation'),
    )
    .innerJoin('outbox as o', 'o.command_id', 'c.id')
    .select(['c.id', 'o.correlation_id'])
    .where('a.job_id', '=', target.jobId)
    .where('a.generation', '=', target.generation)
    .where('a.attempt_no', '=', target.attemptNo)
    .where('a.state', 'in', ['FAILED', 'EXPIRED'])
    .where('a.cycle', '=', job.cycle)
    .executeTakeFirstOrThrow();
  return { video, job, row };
}
async function insertCase(
  trx: Tx,
  target: Target,
  failure: Awaited<ReturnType<typeof loadFailure>>,
) {
  const { video, job, row } = failure;
  const record = await trx
    .insertInto('processing_cases')
    .values({ job_id: target.jobId, cycle: job.cycle, state: 'OPEN', reason: 'RETRY_EXHAUSTED' })
    .returning(['id', 'opened_at'])
    .executeTakeFirstOrThrow();
  const payload = processingFailure.parse({
    eventId: randomUUID(),
    eventType: 'video.processing.dead-letter',
    eventVersion: 1,
    caseId: record.id,
    jobId: target.jobId,
    generation: target.generation,
    videoId: target.videoId,
    profileVersion: job.profile_version,
    causationId: row.id,
    createdAt: record.opened_at.toISOString(),
    correlationId: row.correlation_id,
  });
  await moveToDeadLetter(trx, target, video.state, row.correlation_id);
  await trx
    .insertInto('outbox')
    .values({
      topic: payload.eventType,
      dedupe_key: record.id,
      correlation_id: row.correlation_id,
      payload,
    })
    .execute();
  return record.id;
}
async function moveToDeadLetter(trx: Tx, target: Target, state: string, correlationId: string) {
  await trx
    .updateTable('videos')
    .set({ state: 'DEAD_LETTER', updated_at: sql<Date>`clock_timestamp()` })
    .where('id', '=', target.videoId)
    .execute();
  await trx
    .insertInto('video_history')
    .values({
      video_id: target.videoId,
      from_state: state,
      to_state: 'DEAD_LETTER',
      reason: 'RETRY_EXHAUSTED',
      correlation_id: correlationId,
    })
    .execute();
}
export async function quarantineExhausted(db: Kysely<DB>, input: unknown): Promise<string> {
  const target = exhausted.parse(input);
  return db.transaction().execute(async (trx) => {
    const failure = await loadFailure(trx, target);
    const { video, job } = failure;
    const existing = await trx
      .selectFrom('processing_cases')
      .select('id')
      .where('job_id', '=', target.jobId)
      .where('state', '!=', 'CLOSED')
      .executeTakeFirst();
    if (existing) return existing.id;
    const attempts = await trx
      .selectFrom('video_processing_attempts')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('job_id', '=', target.jobId)
      .where('cycle', '=', job.cycle)
      .where('state', 'in', ['FAILED', 'EXPIRED'])
      .executeTakeFirstOrThrow();
    if (Number(attempts.count) < 3 || video.state !== 'PROCESSING')
      throw new Error('Retry budget not exhausted');
    return insertCase(trx, target, failure);
  });
}
