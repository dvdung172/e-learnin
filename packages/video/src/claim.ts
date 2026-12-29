import { transcode } from '@elearn/contracts';
import type { Command, Decision } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import { sql } from 'kysely';
import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';

const workload = z.strictObject({
  podUid: z.uuid(),
  imageDigest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  deadlineSeconds: z.int().min(90).max(86400),
});
type Workload = z.infer<typeof workload>;
type Tx = Transaction<DB>;

export async function queueVideo(trx: Tx, command: Command): Promise<void> {
  const video = await trx
    .selectFrom('videos')
    .select('state')
    .where('id', '=', command.videoId)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (!['UPLOADED', 'RETRYING'].includes(video.state)) return;
  const job = await trx
    .selectFrom('video_processing_jobs')
    .select('generation')
    .where('id', '=', command.jobId)
    .executeTakeFirstOrThrow();
  if (command.generation !== job.generation) return;
  await trx
    .updateTable('videos')
    .set({ state: 'QUEUED', updated_at: sql<Date>`clock_timestamp()` })
    .where('id', '=', command.videoId)
    .execute();
  await trx
    .insertInto('video_history')
    .values({
      video_id: command.videoId,
      from_state: video.state,
      to_state: 'QUEUED',
      correlation_id: command.correlationId,
      reason: 'DISPATCHED',
    })
    .execute();
}

async function previous(trx: Tx, command: Command, worker: Workload): Promise<Decision | null> {
  const attempt = await trx
    .selectFrom('video_processing_attempts')
    .select([
      'attempt_no',
      'state',
      'lease_until',
      'deadline_at',
      'pod_uid',
      'image_digest',
      sql<boolean>`lease_until>clock_timestamp()`.as('active'),
    ])
    .where('job_id', '=', command.jobId)
    .where('generation', '=', command.generation)
    .executeTakeFirst();
  if (!attempt) return null;
  if (!['RUNNING', 'VERIFYING'].includes(attempt.state)) return { decision: 'OBSOLETE' };
  if (!attempt.active) throw new Error('RECONCILING');
  if (attempt.pod_uid !== worker.podUid || attempt.state !== 'RUNNING')
    return { decision: 'DUPLICATE' };
  if (attempt.image_digest !== worker.imageDigest) throw new Error('COMMAND_MISMATCH');
  return {
    decision: 'ACCEPTED',
    attemptNo: attempt.attempt_no,
    leaseUntil: attempt.lease_until.toISOString(),
    deadlineAt: attempt.deadline_at.toISOString(),
  };
}

async function accept(
  trx: Tx,
  command: Command,
  worker: Workload,
  cycle: number,
): Promise<Decision> {
  const last = await trx
    .selectFrom('video_processing_attempts')
    .select('attempt_no')
    .where('job_id', '=', command.jobId)
    .orderBy('attempt_no', 'desc')
    .limit(1)
    .executeTakeFirst();
  const attempt = await trx
    .insertInto('video_processing_attempts')
    .values({
      job_id: command.jobId,
      attempt_no: (last?.attempt_no ?? 0) + 1,
      generation: command.generation,
      cycle,
      pod_uid: worker.podUid,
      image_digest: worker.imageDigest,
      state: 'RUNNING',
      lease_until: sql<Date>`clock_timestamp()+interval '90 seconds'`,
      deadline_at: sql<Date>`clock_timestamp()+make_interval(secs=>${worker.deadlineSeconds})`,
    })
    .returning(['attempt_no', 'lease_until', 'deadline_at'])
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('videos')
    .set({ state: 'PROCESSING', updated_at: sql<Date>`clock_timestamp()` })
    .where('id', '=', command.videoId)
    .execute();
  await trx
    .insertInto('video_history')
    .values({
      video_id: command.videoId,
      from_state: 'QUEUED',
      to_state: 'PROCESSING',
      correlation_id: command.correlationId,
      reason: 'CLAIMED',
    })
    .execute();
  return {
    decision: 'ACCEPTED',
    attemptNo: attempt.attempt_no,
    leaseUntil: attempt.lease_until.toISOString(),
    deadlineAt: attempt.deadline_at.toISOString(),
  };
}

async function lockJob(trx: Tx, command: Command) {
  const video = await trx
    .selectFrom('videos')
    .select(['state', 'cleanup', 'verified_upload_id'])
    .where('id', '=', command.videoId)
    .where('profile_version', '=', command.profileVersion)
    .forUpdate()
    .executeTakeFirstOrThrow();
  const job = await trx
    .selectFrom('video_processing_jobs as j')
    .innerJoin('processing_commands as c', 'c.job_id', 'j.id')
    .innerJoin('outbox as o', 'o.command_id', 'c.id')
    .select([
      'j.generation',
      'j.cycle',
      'j.winning_attempt',
      sql<boolean>`j.next_attempt_at is null or j.next_attempt_at<=clock_timestamp()`.as('due'),
    ])
    .where('j.id', '=', command.jobId)
    .where('c.id', '=', command.commandId)
    .where('c.generation', '=', command.generation)
    .where('j.video_id', '=', command.videoId)
    .where('j.profile_version', '=', command.profileVersion)
    .where('o.correlation_id', '=', command.correlationId)
    .where('o.topic', '=', command.commandType)
    .where('o.dedupe_key', '=', command.jobId + ':' + command.generation)
    .forUpdate('j')
    .executeTakeFirstOrThrow();
  return { job, video };
}

export function claimCommand(
  db: Kysely<DB>,
  input: unknown,
  verifiedWorkload: unknown,
): Promise<Decision> {
  const command = transcode.parse(input);
  const worker = workload.parse(verifiedWorkload);
  return db.transaction().execute(async (trx): Promise<Decision> => {
    const { video, job } = await lockJob(trx, command);
    if (video.state === 'CANCELLED' || video.cleanup !== 'LIVE') return { decision: 'CANCELLED' };
    if (job.generation !== command.generation || job.winning_attempt !== null)
      return { decision: 'OBSOLETE' };
    const prior = await previous(trx, command, worker);
    if (prior) return prior;
    if (
      !job.due ||
      !video.verified_upload_id ||
      !['UPLOADED', 'RETRYING', 'QUEUED'].includes(video.state)
    )
      throw new Error('RECONCILING');
    await queueVideo(trx, command);
    return accept(trx, command, worker, job.cycle);
  });
}
