import { randomUUID } from 'node:crypto';
import { profile } from '@elearn/contracts';
import type { uploadBody } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import { digest } from '@elearn/video';
import type { Storage } from '@elearn/video';

import type { Kysely, Transaction } from 'kysely';
import { z } from 'zod';
import { ApiProblem } from '../http/problem.ts';

type Upload = z.infer<typeof uploadBody>;

export type Context = { db: Kysely<DB>; store: Storage; actor: string };
type Start = { body: Upload; etag: string; key: string; correlationId: string };
type Ticket = {
  videoId: string;
  sessionId: string;
  partBytes: number;
  partCount: number;
  expiresAt: string;
  lockVersion: number;
};
const ticket = z.object({
  videoId: z.uuid(),
  sessionId: z.uuid(),
  partBytes: z.int(),
  partCount: z.int(),
  expiresAt: z.iso.datetime(),
  lockVersion: z.int(),
});
export const partCount = (size: number): number => Math.ceil(size / profile.partBytes);

async function eligible(trx: Transaction<DB>, actor: string, input: Start) {
  const draft = await trx
    .selectFrom('course_versions as cv')
    .innerJoin('courses as c', 'cv.course_id', 'c.id')
    .innerJoin('lesson_versions as lv', 'lv.version_id', 'cv.id')
    .select(['cv.lock_version', 'lv.video_id'])
    .where('lv.lesson_id', '=', input.body.lessonId)
    .where('cv.id', '=', input.body.versionId)
    .where('cv.state', '=', 'DRAFT')
    .where('c.owner_id', '=', actor)
    .where('c.blocked_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!draft) throw new ApiProblem('FORBIDDEN');
  if (input.etag !== '"' + draft.lock_version + '"') throw new ApiProblem('STALE_VERSION');
  if (draft.video_id) throw new ApiProblem('VIDEO_EXISTS');
  return Number(draft.lock_version) + 1;
}

type Source = {
  bucket: string;
  key: string;
  multipart: string;
  videoId: string;
  sessionId: string;
};
async function createSession(
  trx: Transaction<DB>,
  actor: string,
  input: Start,
  source: Source & { expires: Date },
) {
  const { body } = input;
  const { videoId, sessionId } = source;
  await trx
    .insertInto('videos')
    .values({
      id: videoId,
      lesson_id: body.lessonId,
      created_by: actor,
      state: 'UPLOADING',
      profile_version: profile.version,
    })
    .execute();
  await trx
    .insertInto('upload_sessions')
    .values({
      id: sessionId,
      video_id: videoId,
      version_id: body.versionId,
      initiated_by: actor,
      bucket: source.bucket,
      object_key: source.key,
      multipart_id: source.multipart,
      file_name: body.fileName,
      content_type: body.contentType,
      size_bytes: body.sizeBytes,
      part_bytes: profile.partBytes,
      file_digest: body.sha256,
      correlation_id: input.correlationId,
      state: 'OPEN',
      expires_at: source.expires,
    })
    .execute();
  await trx
    .insertInto('video_history')
    .values({
      video_id: videoId,
      to_state: 'UPLOADING',
      correlation_id: input.correlationId,
      reason: 'UPLOAD_STARTED',
    })
    .execute();
}
async function reserve(
  trx: Transaction<DB>,
  actor: string,
  input: Start,
  source: Source,
): Promise<Ticket> {
  const lockVersion = await eligible(trx, actor, input);
  const { body } = input;
  const { videoId, sessionId } = source;
  const expires = new Date(Date.now() + 3600000);
  await createSession(trx, actor, input, { ...source, expires });
  await trx
    .updateTable('lesson_versions')
    .set({ video_id: videoId })
    .where('version_id', '=', body.versionId)
    .where('lesson_id', '=', body.lessonId)
    .execute();
  await trx
    .updateTable('course_versions')
    .set({ lock_version: lockVersion })
    .where('id', '=', body.versionId)
    .execute();
  const result = {
    videoId,
    sessionId,
    partBytes: profile.partBytes,
    partCount: partCount(body.sizeBytes),
    expiresAt: expires.toISOString(),
    lockVersion,
  };
  await trx
    .insertInto('api_requests')
    .values({
      actor_id: actor,
      operation: 'video.upload',
      request_key: input.key,
      body_digest: digest(JSON.stringify(body)),
      response_status: 201,
      result_ref: JSON.stringify(result),
      expires_at: expires,
    })
    .execute();
  return result;
}

async function replay(ctx: Context, input: Start): Promise<Ticket | undefined> {
  const row = await ctx.db
    .selectFrom('api_requests')
    .select(['body_digest', 'result_ref', 'expires_at'])
    .where('actor_id', '=', ctx.actor)
    .where('operation', '=', 'video.upload')
    .where('request_key', '=', input.key)
    .executeTakeFirst();
  if (!row) return;
  if (row.body_digest !== digest(JSON.stringify(input.body)))
    throw new ApiProblem('IDEMPOTENCY_CONFLICT');
  if (row.expires_at <= new Date() || !row.result_ref) throw new ApiProblem('UPLOAD_EXPIRED');
  return ticket.parse(JSON.parse(row.result_ref));
}

export async function startUpload(ctx: Context, input: Start): Promise<Ticket> {
  const existing = await replay(ctx, input);
  if (existing) return existing;
  await ctx.db.transaction().execute((trx) => eligible(trx, ctx.actor, input));
  const videoId = randomUUID(),
    sessionId = randomUUID();
  const key = 'incoming/videos/' + videoId + '/' + sessionId + '/source';
  const multipart = await ctx.store.initiate(key);
  try {
    return await ctx.db.transaction().execute((trx) =>
      reserve(trx, ctx.actor, input, {
        videoId,
        sessionId,
        key,
        multipart,
        bucket: ctx.store.source,
      }),
    );
  } catch (error) {
    await ctx.store.abort({ object_key: key, multipart_id: multipart });
    const duplicate = await replay(ctx, input);
    if (duplicate) return duplicate;
    throw error;
  }
}
