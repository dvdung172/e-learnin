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
import { videoAccess } from './playback-access.ts';

type Input = z.infer<typeof playBody>;
type Actor = { user: Profile; key: string; lesson: string; signer: KeyObject };
async function learn(trx: Transaction<DB>, actor: Actor, courseId: string, videoId: string) {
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
async function master(trx: Transaction<DB>, videoId: string, profileVersion: string) {
  const asset = await trx
    .selectFrom('video_processing_jobs as j')
    .innerJoin('video_assets as a', (join) =>
      join.onRef('a.job_id', '=', 'j.id').onRef('a.attempt_no', '=', 'j.winning_attempt'),
    )
    .select('a.object_key')
    .where('j.video_id', '=', videoId)
    .where('j.profile_version', '=', profileVersion)
    .where('a.kind', '=', 'MASTER')
    .forShare()
    .executeTakeFirst();
  if (!asset) throw new ApiProblem('NOT_READY');
  return asset;
}
async function signGrant(
  signer: KeyObject,
  response: Access['response'],
  now: number,
): Promise<Access> {
  const path = response.manifestUrl.slice(0, -'master.m3u8'.length);
  const token = await new SignJWT({ path })
    .setProtectedHeader({ alg: 'ES256' })
    .setAudience('elearn-media')
    .setIssuer('elearn-api')
    .setIssuedAt(now)
    .setExpirationTime(now + profile.grantSeconds)
    .sign(signer);
  return { path, token, response };
}

export async function playback(db: Kysely<DB>, actor: Actor, input: Input): Promise<Access> {
  return db.transaction().execute(async (trx) => {
    const row = await videoAccess(trx, actor.user.id, { ...input, lessonId: actor.lesson });
    if (row.state !== 'COMPLETED') throw new ApiProblem('NOT_READY');
    const asset = await master(trx, row.id, row.profile_version);
    const extra = input.mode === 'LEARN' ? await learn(trx, actor, row.courseId, row.id) : {};
    const now = Math.floor(Date.now() / 1000);
    const response = {
      ...extra,
      videoId: row.id,
      manifestUrl: '/' + asset.object_key,
      expiresAt: new Date((now + profile.grantSeconds) * 1000).toISOString(),
    };
    return signGrant(actor.signer, response, now);
  });
}

export async function status(
  db: Kysely<DB>,
  user: Profile,
  videoId: string,
): Promise<Record<string, unknown>> {
  return db.transaction().execute(async (trx) => {
    const row = await videoAccess(trx, user.id, { mode: 'STATUS', videoId });
    let sessions = trx
      .selectFrom('upload_sessions as u')
      .innerJoin('course_versions as cv', 'cv.id', 'u.version_id')
      .select(['u.size_bytes', 'u.state'])
      .where('cv.course_id', '=', row.courseId)
      .where('u.video_id', '=', row.id);
    if (row.verified_upload_id) sessions = sessions.where('u.id', '=', row.verified_upload_id);
    const upload = await sessions.orderBy('u.updated_at', 'desc').limit(1).executeTakeFirst();
    if (!upload) throw new ApiProblem('VIDEO_NOT_FOUND');
    const variants = await trx
      .selectFrom('video_processing_jobs as j')
      .innerJoin('video_assets as a', (join) =>
        join.onRef('j.id', '=', 'a.job_id').onRef('j.winning_attempt', '=', 'a.attempt_no'),
      )
      .select('a.height')
      .where('j.video_id', '=', videoId)
      .where('j.profile_version', '=', row.profile_version)
      .where('a.kind', '=', 'VARIANT')
      .orderBy('height')
      .execute();
    return {
      videoId,
      state: row.state,
      updatedAt: row.updated_at.toISOString(),
      confirmedBytes: upload.state === 'VERIFIED' ? Number(upload.size_bytes) : 0,
      variants,
      ...(row.duration_ms ? { durationMs: Number(row.duration_ms) } : {}),
    };
  });
}
