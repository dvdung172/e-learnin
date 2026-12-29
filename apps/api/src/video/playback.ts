import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { profile } from '@elearn/contracts';
import type { playBody } from '@elearn/contracts';
import { digest } from '@elearn/video';
import type { DB } from '@elearn/persistence';
import type { Kysely, Transaction } from 'kysely';
import type { z } from 'zod';
import type { KeyObject } from 'node:crypto';
import type { Profile } from '../identity/session-reader.ts';
import { ApiProblem } from '../http/problem.ts';

type Input = z.infer<typeof playBody>;
type Actor = { user: Profile; key: string; lesson: string; signer: KeyObject };
async function review(trx: Kysely<DB>, version: string, user: Profile) {
  if (!user.roles.includes('REVIEWER')) return false;
  const row = await trx
    .selectFrom('course_reviews')
    .select('id')
    .where('version_id', '=', version)
    .where('reviewer_id', '=', user.id)
    .where('state', '=', 'OPEN')
    .executeTakeFirst();
  return Boolean(row);
}
async function requireEnrollment(trx: Transaction<DB>, actor: Actor, courseId: string) {
  const enrollment = await trx
    .selectFrom('enrollments')
    .select('user_id')
    .where('user_id', '=', actor.user.id)
    .where('course_id', '=', courseId)
    .where('revoked_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!actor.user.roles.includes('STUDENT') || !enrollment) throw new ApiProblem('FORBIDDEN');
}
async function learn(trx: Transaction<DB>, actor: Actor, courseId: string, videoId: string) {
  await requireEnrollment(trx, actor, courseId);
  const operation = 'playback:' + actor.lesson;
  const saved = await trx
    .selectFrom('api_requests')
    .select(['result_ref', 'body_digest'])
    .where('actor_id', '=', actor.user.id)
    .where('operation', '=', operation)
    .where('request_key', '=', actor.key)
    .executeTakeFirst();
  const prior = await trx
    .selectFrom('lesson_progress')
    .select(['video_id', 'position_ms', 'playback_id'])
    .where('user_id', '=', actor.user.id)
    .where('lesson_id', '=', actor.lesson)
    .executeTakeFirst();
  const positionMs = prior?.video_id === videoId ? Number(prior.position_ms) : 0;
  if (saved) {
    if (saved.body_digest !== digest(videoId) || saved.result_ref !== prior?.playback_id)
      throw new ApiProblem('IDEMPOTENCY_CONFLICT');
    return { playbackId: prior.playback_id, positionMs };
  }
  const playbackId = randomUUID();
  const values = {
    video_id: videoId,
    playback_id: playbackId,
    position_ms: positionMs,
    last_seq: 0,
  };
  await trx
    .insertInto('lesson_progress')
    .values({ ...values, user_id: actor.user.id, lesson_id: actor.lesson, course_id: courseId })
    .onConflict((c) => c.columns(['user_id', 'lesson_id']).doUpdateSet(values))
    .execute();
  await trx
    .insertInto('api_requests')
    .values({
      actor_id: actor.user.id,
      operation,
      request_key: actor.key,
      body_digest: digest(videoId),
      response_status: 200,
      result_ref: playbackId,
      expires_at: new Date(Date.now() + 3600000),
    })
    .execute();
  return { playbackId, positionMs };
}
type Access = {
  token: string;
  path: string;
  response: {
    videoId: string;
    manifestUrl: string;
    expiresAt: string;
    playbackId?: string;
    positionMs?: number;
  };
};
async function master(trx: Transaction<DB>, videoId: string) {
  return trx
    .selectFrom('video_processing_jobs as j')
    .innerJoin('video_assets as a', (join) =>
      join.onRef('a.job_id', '=', 'j.id').onRef('a.attempt_no', '=', 'j.winning_attempt'),
    )
    .select('a.object_key')
    .where('j.video_id', '=', videoId)
    .where('j.profile_version', '=', profile.version)
    .where('a.kind', '=', 'MASTER')
    .executeTakeFirstOrThrow();
}
export async function playback(db: Kysely<DB>, actor: Actor, input: Input): Promise<Access> {
  const now = Math.floor(Date.now() / 1000);
  const response = await db.transaction().execute(async (trx) => {
    const row = await trx
      .selectFrom('lesson_versions as l')
      .innerJoin('course_versions as cv', 'cv.id', 'l.version_id')
      .innerJoin('courses as c', 'c.id', 'cv.course_id')
      .innerJoin('videos as v', 'v.id', 'l.video_id')
      .select(['c.id', 'c.owner_id', 'cv.state as versionState', 'v.id as videoId', 'v.state'])
      .where('c.blocked_at', 'is', null)
      .where('l.lesson_id', '=', actor.lesson)
      .where('cv.id', '=', input.versionId)
      .where('v.cleanup', '=', 'LIVE')
      .executeTakeFirst();
    if (!row) throw new ApiProblem('VIDEO_NOT_FOUND');
    const { user } = actor;
    if (input.mode === 'PREVIEW') {
      const owner = user.roles.includes('INSTRUCTOR') && row.owner_id === user.id;
      if (
        !owner &&
        !(row.versionState === 'IN_REVIEW' && (await review(trx, input.versionId, user)))
      )
        throw new ApiProblem('FORBIDDEN');
    } else if (row.versionState !== 'PUBLISHED') throw new ApiProblem('FORBIDDEN');
    const extra = input.mode === 'LEARN' ? await learn(trx, actor, row.id, row.videoId) : {};
    if (row.state !== 'COMPLETED') throw new ApiProblem('NOT_READY');
    const asset = await master(trx, row.videoId);
    return {
      ...extra,
      videoId: row.videoId,
      manifestUrl: '/' + asset.object_key,
      expiresAt: new Date((now + profile.grantSeconds) * 1000).toISOString(),
    };
  });
  const path = response.manifestUrl.slice(0, -'master.m3u8'.length);
  const token = await new SignJWT({ path })
    .setProtectedHeader({ alg: 'ES256' })
    .setAudience('elearn-media')
    .setIssuer('elearn-api')
    .setIssuedAt(now)
    .setExpirationTime(now + profile.grantSeconds)
    .sign(actor.signer);
  return { path, token, response };
}

export async function status(
  db: Kysely<DB>,
  user: Profile,
  videoId: string,
): Promise<Record<string, unknown>> {
  const row = await db
    .selectFrom('videos as v')
    .innerJoin('upload_sessions as u', 'u.video_id', 'v.id')
    .innerJoin('lessons as l', 'v.lesson_id', 'l.id')
    .innerJoin('courses as c', 'l.course_id', 'c.id')
    .select([
      'v.state',
      'v.updated_at',
      'v.duration_ms',
      'u.version_id',
      'u.size_bytes',
      'u.state as uploadState',
      'c.owner_id',
    ])
    .where('v.id', '=', videoId)
    .where('v.cleanup', '=', 'LIVE')
    .executeTakeFirst();
  if (
    !row ||
    !(
      user.roles.includes('OPERATOR') ||
      (row.owner_id === user.id && user.roles.includes('INSTRUCTOR')) ||
      (await review(db, row.version_id, user))
    )
  )
    throw new ApiProblem('VIDEO_NOT_FOUND');
  const variants = await db
    .selectFrom('video_processing_jobs as j')
    .innerJoin('video_assets as a', (join) =>
      join.onRef('j.id', '=', 'a.job_id').onRef('j.winning_attempt', '=', 'a.attempt_no'),
    )
    .select('a.height')
    .where('j.video_id', '=', videoId)
    .where('a.kind', '=', 'VARIANT')
    .orderBy('height')
    .execute();
  return {
    videoId,
    state: row.state,
    updatedAt: row.updated_at.toISOString(),
    confirmedBytes: row.uploadState === 'VERIFIED' ? Number(row.size_bytes) : 0,
    variants,
    ...(row.duration_ms ? { durationMs: Number(row.duration_ms) } : {}),
  };
}
