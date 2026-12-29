import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';
import type { DB } from '@elearn/persistence';
import type { Report, heartbeat } from '@elearn/contracts';
import { prefix } from '@elearn/contracts';
import type { z } from 'zod';
import { asset } from './verify.ts';
import type { Attempt } from './verify.ts';

export interface Owner {
  podUid: string;
  imageDigest: string;
}
export type Ref = { jobId: string; attemptNo: number; generation: number };
export async function lookup(
  db: Kysely<DB>,
  ref: Ref,
  owner: Owner,
): Promise<Attempt & { state: string; hash: string | null; active: boolean }> {
  const row = await db
    .selectFrom('video_processing_attempts as a')
    .innerJoin('video_processing_jobs as j', 'j.id', 'a.job_id')
    .innerJoin('videos as v', 'v.id', 'j.video_id')
    .innerJoin('upload_sessions as u', 'u.id', 'v.verified_upload_id')
    .select([
      'a.state',
      'a.report_digest',
      'j.video_id',
      'j.profile_version',
      'u.file_digest',
      'u.correlation_id',
      sql<boolean>`a.lease_until>clock_timestamp() and v.state='PROCESSING' and v.cleanup='LIVE'`.as(
        'active',
      ),
    ])
    .where('a.job_id', '=', ref.jobId)
    .where('a.attempt_no', '=', ref.attemptNo)
    .where('a.generation', '=', ref.generation)
    .where('j.generation', '=', ref.generation)
    .where('a.pod_uid', '=', owner.podUid)
    .where('a.image_digest', '=', owner.imageDigest)
    .executeTakeFirstOrThrow();
  return {
    ...ref,
    imageDigest: owner.imageDigest,
    state: row.state,
    hash: row.report_digest,
    active: row.active,
    videoId: row.video_id,
    profileVersion: row.profile_version,
    sourceDigest: row.file_digest,
    correlationId: row.correlation_id,
  };
}

function fenced(db: Kysely<DB>, ref: Ref, owner: Owner) {
  return db
    .updateTable('video_processing_attempts')
    .where('job_id', '=', ref.jobId)
    .where('generation', '=', ref.generation)
    .where('attempt_no', '=', ref.attemptNo)
    .where('pod_uid', '=', owner.podUid)
    .where('image_digest', '=', owner.imageDigest)
    .where('lease_until', '>', sql<Date>`clock_timestamp()`);
}

export async function beat(
  db: Kysely<DB>,
  ref: Ref,
  owner: Owner,
  input: z.infer<typeof heartbeat>,
): Promise<Record<string, unknown>> {
  const current = await lookup(db, ref, owner);
  if (!current.active) return { stop: true };
  const row = await fenced(db, ref, owner)
    .where('state', 'in', ['RUNNING', 'VERIFYING'])
    .where('heartbeat_seq', '<', String(input.seq))
    .set({
      heartbeat_seq: input.seq,
      progress: input,
      lease_until: sql<Date>`least(deadline_at,clock_timestamp()+interval '90 seconds')`,
    })
    .returning(['lease_until', 'deadline_at'])
    .executeTakeFirst();
  if (row)
    return {
      stop: false,
      acceptedSeq: input.seq,
      leaseUntil: row.lease_until.toISOString(),
      deadlineAt: row.deadline_at.toISOString(),
    };
  const saved = await db
    .selectFrom('video_processing_attempts')
    .select(['heartbeat_seq', 'lease_until', 'deadline_at'])
    .where('job_id', '=', ref.jobId)
    .where('attempt_no', '=', ref.attemptNo)
    .where('state', 'in', ['RUNNING', 'VERIFYING'])
    .executeTakeFirst();
  if (!saved) return { stop: true };
  return {
    stop: false,
    acceptedSeq: Number(saved.heartbeat_seq),
    leaseUntil: saved.lease_until.toISOString(),
    deadlineAt: saved.deadline_at.toISOString(),
  };
}

function reportKey(ref: Ref) {
  return 'reports/' + ref.jobId + '/' + ref.attemptNo + '/result.json';
}

export async function freeze(db: Kysely<DB>, ref: Ref, owner: Owner, hash: string): Promise<void> {
  const updated = await fenced(db, ref, owner)
    .where('state', '=', 'RUNNING')
    .set({ state: 'VERIFYING', report_digest: hash, report_key: reportKey(ref) })
    .executeTakeFirst();
  if (!updated.numUpdatedRows) throw new Error('Lost lease');
}

async function saveAssets(trx: Transaction<DB>, attempt: Attempt, report: Report, bucket: string) {
  const root = 'media/' + prefix(attempt, attempt.attemptNo);
  for (const file of report.files.filter((item) => !item.path.endsWith('.ts'))) {
    await trx
      .insertInto('video_assets')
      .values({
        job_id: attempt.jobId,
        attempt_no: attempt.attemptNo,
        bucket,
        object_key: root + file.path,
        digest: file.digest,
        size_bytes: file.size,
        ...asset(file),
      })
      .execute();
  }
}

async function lockJob(trx: Transaction<DB>, { videoId, jobId, generation }: Attempt) {
  await trx
    .selectFrom('videos')
    .select('id')
    .where('id', '=', videoId)
    .where('state', '=', 'PROCESSING')
    .where('cleanup', '=', 'LIVE')
    .forUpdate()
    .executeTakeFirstOrThrow();
  await trx
    .selectFrom('video_processing_jobs')
    .select('id')
    .where('id', '=', jobId)
    .where('generation', '=', generation)
    .where('winning_attempt', 'is', null)
    .forUpdate()
    .executeTakeFirstOrThrow();
}
export async function commit(
  db: Kysely<DB>,
  attempt: Attempt,
  owner: Owner,
  output: { report: Report; bucket: string; hash: string },
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const { jobId, videoId, attemptNo } = attempt;
    await lockJob(trx, attempt);
    const winner = await fenced(trx, attempt, owner)
      .where('state', '=', 'VERIFYING')
      .where('report_digest', '=', output.hash)
      .set({ state: 'SUCCEEDED', finished_at: sql<Date>`clock_timestamp()` })
      .executeTakeFirst();
    if (!winner.numUpdatedRows) throw new Error('Lost ownership');
    await saveAssets(trx, attempt, output.report, output.bucket);
    await trx
      .updateTable('video_processing_jobs')
      .set({ winning_attempt: attemptNo, updated_at: sql<Date>`clock_timestamp()` })
      .where('id', '=', jobId)
      .execute();
    await trx
      .updateTable('videos')
      .set({
        state: 'COMPLETED',
        duration_ms: output.report.durationMs,
        updated_at: sql<Date>`clock_timestamp()`,
      })
      .where('id', '=', videoId)
      .execute();
    await trx
      .insertInto('video_history')
      .values({
        video_id: videoId,
        from_state: 'PROCESSING',
        to_state: 'COMPLETED',
        correlation_id: attempt.correlationId,
        reason: 'ASSETS_VERIFIED',
      })
      .execute();
  });
}

export async function fail(db: Kysely<DB>, attempt: Attempt, owner: Owner): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const video = await trx
      .updateTable('videos')
      .set({ state: 'PROCESSING_FAILED', updated_at: sql<Date>`clock_timestamp()` })
      .where('id', '=', attempt.videoId)
      .where('state', '=', 'PROCESSING')
      .executeTakeFirst();
    const updated = await fenced(trx, attempt, owner)
      .where('state', '=', 'RUNNING')
      .set({
        state: 'FAILED',
        error_code: 'MEDIA_INVALID',
        finished_at: sql<Date>`clock_timestamp()`,
      })
      .executeTakeFirst();
    if (!video.numUpdatedRows || !updated.numUpdatedRows) throw new Error('Lost ownership');
    await trx
      .insertInto('video_history')
      .values({
        video_id: attempt.videoId,
        from_state: 'PROCESSING',
        to_state: 'PROCESSING_FAILED',
        correlation_id: attempt.correlationId,
        reason: 'MEDIA_INVALID',
      })
      .execute();
  });
}
