import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { DB } from '@elearn/persistence';
import { z } from 'zod';
import { recordVerifiedSource } from './source.ts';
import type { Storage } from './storage.ts';

const notification = z.object({
  action: z.literal('CompleteMultipartUpload'),
  bucket: z.string(),
  object: z.object({ key: z.string(), size: z.int().positive(), eTag: z.string().min(1) }),
});
function checkNotification(
  input: unknown,
  store: Storage,
  key: string,
  head: { size: number; etag: string },
) {
  if (input !== undefined) {
    const event = notification.parse(input);
    if (
      event.bucket !== store.source ||
      event.object.key !== key ||
      event.object.size !== head.size ||
      event.object.eTag.replaceAll('"', '') !== head.etag.replaceAll('"', '')
    )
      throw new Error('Source notification mismatch');
  }
}
export async function verifyObject(
  db: Kysely<DB>,
  store: Storage,
  key: string,
  input?: unknown,
): Promise<string> {
  const row = await db
    .selectFrom('upload_sessions as u')
    .innerJoin('videos as v', 'v.id', 'u.video_id')
    .innerJoin('lessons as l', 'l.id', 'v.lesson_id')
    .select([
      'u.id',
      'u.video_id',
      'u.content_type',
      'u.correlation_id',
      'u.size_bytes',
      'v.profile_version',
      'l.course_id',
    ])
    .where('u.bucket', '=', store.source)
    .where('u.object_key', '=', key)
    .where('u.state', 'in', ['COMPLETING', 'VERIFIED'])
    .executeTakeFirstOrThrow();
  const head = await store.head(key);
  if (head.size !== Number(row.size_bytes)) throw new Error('Source size mismatch');
  checkNotification(input, store, key, head);
  const command = await recordVerifiedSource(db, {
    eventId: randomUUID(),
    eventType: 'video.source.verified',
    eventVersion: 1,
    createdAt: new Date().toISOString(),
    correlationId: row.correlation_id,
    videoId: row.video_id,
    courseId: row.course_id,
    uploadSessionId: row.id,
    profileVersion: row.profile_version,
    fileSize: head.size,
    bucket: store.source,
    objectKey: key,
    contentType: row.content_type,
  });
  return command.commandId;
}
