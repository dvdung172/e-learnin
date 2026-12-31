import type { signBody, completeBody } from '@elearn/contracts';
import { digest, SourceAccessDenied, verifyObject } from '@elearn/video';

import { sql } from 'kysely';
import type { z } from 'zod';
import { ApiProblem } from '../http/problem.ts';

import { partCount } from './reservation.ts';
import type { Context } from './reservation.ts';
import { lockUpload } from './upload-access.ts';
import type { Session } from './upload-access.ts';

export { startUpload } from './reservation.ts';

function uploadTarget(
  store: Context['store'],
  videoId: string,
  input: z.infer<typeof signBody> | z.infer<typeof completeBody>,
) {
  return {
    videoId,
    sessionId: input.sessionId,
    sha256: 'fileSha256' in input ? input.fileSha256 : input.sha256,
    bucket: store.source,
  };
}

function size(row: Session, n: number): number {
  return Math.min(
    Number(row.size_bytes) - (n - 1) * Number(row.part_bytes),
    Number(row.part_bytes),
  );
}

function validateParts(row: Session, input: z.infer<typeof signBody>): void {
  if (row.state !== 'OPEN') throw new ApiProblem('UPLOAD_EXPIRED');
  for (const part of input.parts) {
    if (part.sizeBytes !== size(row, part.partNo)) throw new ApiProblem('INVALID_PART');
  }
}

type Signed = { partNo: number; url: string; headers: Record<string, string>; expiresAt: string };
export async function sign(
  ctx: Context,
  videoId: string,
  input: z.infer<typeof signBody>,
): Promise<{ parts: Signed[] }> {
  const target = uploadTarget(ctx.store, videoId, input);
  const row = await ctx.db.transaction().execute((trx) => lockUpload(trx, ctx.actor, target));
  validateParts(row, input);
  const parts = await Promise.all(
    input.parts.map(async (part) => ({
      partNo: part.partNo,
      url: await ctx.store.part(row, part.partNo, part.sizeBytes),
      headers: {},
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    })),
  );
  await ctx.db.transaction().execute(async (trx) => {
    const open = await lockUpload(trx, ctx.actor, target);
    if (
      open.state !== 'OPEN' ||
      open.object_key !== row.object_key ||
      open.multipart_id !== row.multipart_id
    )
      throw new ApiProblem('UPLOAD_EXPIRED');
    for (const part of input.parts) {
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
  return { parts };
}

async function beginCompletion(
  ctx: Context,
  videoId: string,
  input: z.infer<typeof completeBody>,
  key: string,
) {
  return ctx.db.transaction().execute(async (trx) => {
    const target = uploadTarget(ctx.store, videoId, input);
    const row = await lockUpload(trx, ctx.actor, target);
    if (input.partCount !== partCount(Number(row.size_bytes)))
      throw new ApiProblem('MISSING_PARTS');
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
    return row;
  });
}
export async function complete(
  ctx: Context,
  videoId: string,
  input: z.infer<typeof completeBody>,
  key: string,
): Promise<{ videoId: string; state: string; statusUrl: string }> {
  const row = await beginCompletion(ctx, videoId, input, key);
  if (row.state !== 'VERIFIED') {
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
    try {
      await verifyObject(ctx.db, ctx.store, row.object_key);
    } catch (error) {
      if (error instanceof SourceAccessDenied) throw new ApiProblem('FORBIDDEN');
      throw error;
    }
  }
  const target = uploadTarget(ctx.store, videoId, input);
  const latest = await ctx.db.transaction().execute((trx) => lockUpload(trx, ctx.actor, target));
  return { videoId, state: latest.videoState, statusUrl: '/api/v1/videos/' + videoId + '/status' };
}
