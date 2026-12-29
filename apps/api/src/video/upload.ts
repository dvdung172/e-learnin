import type { signBody, completeBody } from '@elearn/contracts';
import type { DB } from '@elearn/persistence';
import { digest, verifyObject } from '@elearn/video';

import { sql } from 'kysely';
import type { Selectable } from 'kysely';
import type { z } from 'zod';
import { ApiProblem } from '../http/problem.ts';

import { partCount } from './reservation.ts';
import type { Context } from './reservation.ts';
export { startUpload } from './reservation.ts';
type Session = Selectable<DB['upload_sessions']>;
async function session(ctx: Context, videoId: string, id: string, sha: string): Promise<Session> {
  const row = await ctx.db
    .selectFrom('upload_sessions as u')
    .innerJoin('lesson_versions as lv', (join) =>
      join.onRef('u.version_id', '=', 'lv.version_id').onRef('u.video_id', '=', 'lv.video_id'),
    )
    .innerJoin('courses as c', 'lv.course_id', 'c.id')
    .selectAll('u')
    .where('u.id', '=', id)
    .where('u.video_id', '=', videoId)
    .where('u.initiated_by', '=', ctx.actor)
    .where('c.owner_id', '=', ctx.actor)
    .where('c.blocked_at', 'is', null)
    .executeTakeFirst();
  if (!row) throw new ApiProblem('VIDEO_NOT_FOUND');
  if (row.file_digest !== sha) throw new ApiProblem('FILE_CHANGED');
  if (row.expires_at <= new Date() && row.state !== 'VERIFIED')
    throw new ApiProblem('UPLOAD_EXPIRED');
  return row;
}

function size(row: Session, n: number): number {
  return Math.min(
    Number(row.size_bytes) - (n - 1) * Number(row.part_bytes),
    Number(row.part_bytes),
  );
}
type Signed = { partNo: number; url: string; headers: Record<string, string>; expiresAt: string };
export async function sign(
  ctx: Context,
  videoId: string,
  input: z.infer<typeof signBody>,
): Promise<{ parts: Signed[] }> {
  const row = await session(ctx, videoId, input.sessionId, input.fileSha256);
  if (row.state !== 'OPEN') throw new ApiProblem('UPLOAD_EXPIRED');
  await ctx.db.transaction().execute(async (trx) => {
    const open = await trx
      .selectFrom('upload_sessions')
      .select('state')
      .where('id', '=', row.id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (open.state !== 'OPEN') throw new ApiProblem('UPLOAD_EXPIRED');
    for (const part of input.parts) {
      if (part.sizeBytes !== size(row, part.partNo)) throw new ApiProblem('INVALID_PART');
      await trx
        .insertInto('upload_parts')
        .values({
          session_id: row.id,
          part_no: part.partNo,
          size_bytes: part.sizeBytes,
          digest: part.sha256,
        })
        .onConflict((c) => c.doNothing())
        .execute();
      const saved = await trx
        .selectFrom('upload_parts')
        .select('digest')
        .where('session_id', '=', row.id)
        .where('part_no', '=', part.partNo)
        .executeTakeFirstOrThrow();
      if (saved.digest !== part.sha256) throw new ApiProblem('FILE_CHANGED');
    }
  });
  return {
    parts: await Promise.all(
      input.parts.map(async (part) => ({
        partNo: part.partNo,
        url: await ctx.store.part(row, part.partNo, part.sizeBytes),
        headers: {},
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      })),
    ),
  };
}

async function beginCompletion(
  ctx: Context,
  row: Session,
  input: z.infer<typeof completeBody>,
  key: string,
) {
  const videoId = row.video_id;
  await ctx.db.transaction().execute(async (trx) => {
    const operation = 'video.complete:' + videoId;
    const hash = digest(JSON.stringify(input));
    await trx
      .insertInto('api_requests')
      .values({
        actor_id: ctx.actor,
        operation,
        request_key: key,
        body_digest: hash,
        expires_at: row.expires_at,
        response_status: 202,
        result_ref: videoId,
      })
      .onConflict((c) => c.doNothing())
      .execute();
    const ref = await trx
      .selectFrom('api_requests')
      .select('body_digest')
      .where('actor_id', '=', ctx.actor)
      .where('operation', '=', operation)
      .where('request_key', '=', key)
      .executeTakeFirstOrThrow();
    if (hash !== ref.body_digest) throw new ApiProblem('IDEMPOTENCY_CONFLICT');
    const parts = await trx
      .selectFrom('upload_parts')
      .select('part_no')
      .where('session_id', '=', row.id)
      .execute();
    if (parts.length !== input.partCount) throw new ApiProblem('MISSING_PARTS');
    await trx
      .updateTable('upload_sessions')
      .set({ state: 'COMPLETING', updated_at: sql<Date>`clock_timestamp()` })
      .where('id', '=', row.id)
      .where('state', '=', 'OPEN')
      .execute();
  });
}
export async function complete(
  ctx: Context,
  videoId: string,
  input: z.infer<typeof completeBody>,
  key: string,
): Promise<{ videoId: string; state: string; statusUrl: string }> {
  const row = await session(ctx, videoId, input.sessionId, input.sha256);
  if (input.partCount !== partCount(Number(row.size_bytes))) throw new ApiProblem('MISSING_PARTS');
  await beginCompletion(ctx, row, input, key);
  if (row.state !== 'VERIFIED') {
    if (!['OPEN', 'COMPLETING'].includes(row.state)) throw new ApiProblem('UPLOAD_EXPIRED');
    try {
      await ctx.store.complete(
        row,
        Array.from({ length: input.partCount }, (_, i) => size(row, i + 1)),
      );
    } catch (error) {
      if (error instanceof Error && error.message === 'MISSING_PARTS') {
        await ctx.db
          .updateTable('upload_sessions')
          .set({ state: 'OPEN' })
          .where('id', '=', row.id)
          .where('state', '=', 'COMPLETING')
          .execute();
        throw new ApiProblem('MISSING_PARTS');
      }
      await ctx.store.head(row.object_key);
    }
    await verifyObject(ctx.db, ctx.store, row.object_key);
  }
  const video = await ctx.db
    .selectFrom('videos')
    .select('state')
    .where('id', '=', videoId)
    .executeTakeFirstOrThrow();
  return { videoId, state: video.state, statusUrl: '/api/v1/videos/' + videoId + '/status' };
}
