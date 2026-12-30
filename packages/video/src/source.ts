import { verifiedSource, transcode } from '@elearn/contracts';
import type { Command } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';

type Source = ReturnType<typeof verifiedSource.parse>;

export class SourceAccessDenied extends Error {
  constructor() {
    super('Source upload access denied');
  }
}

async function lockSourceAccess(trx: Transaction<DB>, event: Source) {
  const session = await trx
    .selectFrom('upload_sessions')
    .select(['initiated_by', 'version_id', 'state'])
    .where('id', '=', event.uploadSessionId)
    .where('video_id', '=', event.videoId)
    .executeTakeFirst();
  if (!session) throw new SourceAccessDenied();
  if (session.state === 'VERIFIED') return session;
  const instructor = await trx
    .selectFrom('users as actor')
    .innerJoin('user_roles as role', 'role.user_id', 'actor.id')
    .select('actor.id')
    .where('actor.id', '=', session.initiated_by)
    .where('actor.status', '=', 'ACTIVE')
    .where('role.role_code', '=', 'INSTRUCTOR')
    .forShare()
    .executeTakeFirst();
  if (!instructor) throw new SourceAccessDenied();
  const course = await trx
    .selectFrom('courses')
    .select('id')
    .where('id', '=', event.courseId)
    .where('owner_id', '=', instructor.id)
    .where('blocked_at', 'is', null)
    .forShare()
    .executeTakeFirst();
  if (!course) throw new SourceAccessDenied();
  const version = await trx
    .selectFrom('course_versions')
    .select('id')
    .where('id', '=', session.version_id)
    .where('course_id', '=', course.id)
    .where('state', '=', 'DRAFT')
    .forShare()
    .executeTakeFirst();
  if (!version) throw new SourceAccessDenied();
  const lesson = await trx
    .selectFrom('lesson_versions')
    .select('lesson_id')
    .where('version_id', '=', version.id)
    .where('course_id', '=', course.id)
    .where('video_id', '=', event.videoId)
    .forShare()
    .executeTakeFirst();
  if (!lesson) throw new SourceAccessDenied();
  return session;
}

async function verify(trx: Transaction<DB>, event: Source) {
  const session = await lockSourceAccess(trx, event);
  const row = await trx
    .selectFrom('videos as v')
    .innerJoin('lessons as l', 'l.id', 'v.lesson_id')
    .innerJoin('courses as c', 'c.id', 'l.course_id')
    .innerJoin('upload_sessions as u', 'u.video_id', 'v.id')
    .innerJoin('course_versions as cv', 'cv.id', 'u.version_id')
    .innerJoin('lesson_versions as lv', (join) =>
      join.onRef('lv.version_id', '=', 'cv.id').onRef('lv.lesson_id', '=', 'v.lesson_id'),
    )
    .select(['v.state', 'v.verified_upload_id', 'u.state as uploadState'])
    .where('v.id', '=', event.videoId)
    .where('v.profile_version', '=', event.profileVersion)
    .where('c.id', '=', event.courseId)
    .whereRef('cv.course_id', '=', 'c.id')
    .whereRef('c.owner_id', '=', 'v.created_by')
    .whereRef('c.owner_id', '=', 'u.initiated_by')
    .where('u.id', '=', event.uploadSessionId)
    .where('u.initiated_by', '=', session.initiated_by)
    .where('u.version_id', '=', session.version_id)
    .where('u.object_key', '=', event.objectKey)
    .where('u.bucket', '=', event.bucket)
    .where('u.size_bytes', '=', String(event.fileSize))
    .where('u.content_type', '=', event.contentType)
    .where('u.correlation_id', '=', event.correlationId)
    .where('lv.video_id', '=', event.videoId)
    .where('v.cleanup', '=', 'LIVE')
    .forUpdate(['v', 'u'])
    .executeTakeFirst();
  if (!row || (session.state === 'VERIFIED' && row.uploadState !== 'VERIFIED'))
    throw new SourceAccessDenied();
  return row;
}

async function createCommand(trx: Transaction<DB>, event: Source): Promise<Command> {
  const job = await trx
    .insertInto('video_processing_jobs')
    .values({ video_id: event.videoId, profile_version: event.profileVersion })
    .returning(['id', 'generation'])
    .executeTakeFirstOrThrow();
  const record = await trx
    .insertInto('processing_commands')
    .values({ job_id: job.id, generation: job.generation })
    .returning(['id', 'created_at'])
    .executeTakeFirstOrThrow();
  const command = transcode.parse({
    commandId: record.id,
    commandType: 'video.transcode.requested',
    commandVersion: 1,
    jobId: job.id,
    generation: job.generation,
    videoId: event.videoId,
    profileVersion: event.profileVersion,
    causationId: event.eventId,
    correlationId: event.correlationId,
    createdAt: record.created_at.toISOString(),
  });
  await trx
    .insertInto('outbox')
    .values({
      topic: command.commandType,
      dedupe_key: job.id + ':' + job.generation,
      command_id: command.commandId,
      payload: command,
      correlation_id: event.correlationId,
    })
    .execute();
  return command;
}

async function markUploaded(trx: Transaction<DB>, event: Source): Promise<void> {
  await trx
    .updateTable('upload_sessions')
    .set({ state: 'VERIFIED', updated_at: sql<Date>`clock_timestamp()` })
    .where('id', '=', event.uploadSessionId)
    .execute();
  await trx
    .updateTable('videos')
    .set({
      state: 'UPLOADED',
      verified_upload_id: event.uploadSessionId,
      updated_at: sql<Date>`clock_timestamp()`,
    })
    .where('id', '=', event.videoId)
    .execute();
  await trx
    .insertInto('video_history')
    .values({
      video_id: event.videoId,
      from_state: 'UPLOADING',
      to_state: 'UPLOADED',
      reason: 'SOURCE_VERIFIED',
      correlation_id: event.correlationId,
    })
    .execute();
}

export async function recordVerifiedSource(db: Kysely<DB>, input: unknown): Promise<Command> {
  const event = verifiedSource.parse(input);
  return db.transaction().execute(async (trx) => {
    const current = await verify(trx, event);
    if (
      current.uploadState === 'VERIFIED' &&
      current.verified_upload_id === event.uploadSessionId
    ) {
      const existing = await trx
        .selectFrom('video_processing_jobs as j')
        .innerJoin('processing_commands as c', 'j.id', 'c.job_id')
        .innerJoin('outbox as o', 'o.command_id', 'c.id')
        .select('o.payload')
        .where('j.video_id', '=', event.videoId)
        .where('j.profile_version', '=', event.profileVersion)
        .where('c.generation', '=', 1)
        .executeTakeFirstOrThrow();
      return transcode.parse(existing.payload);
    }
    if (current.state !== 'UPLOADING' || !['OPEN', 'COMPLETING'].includes(current.uploadState))
      throw new Error('Source no longer eligible');
    await trx
      .insertInto('inbox')
      .values({
        source: event.eventType,
        message_id: event.eventId,
        correlation_id: event.correlationId,
        outcome: 'VERIFIED',
      })
      .execute();
    await markUploaded(trx, event);
    return createCommand(trx, event);
  });
}
