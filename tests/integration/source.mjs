import { randomUUID } from 'node:crypto';

export async function course(db) {
  const { id: owner } = await db
    .insertInto('users')
    .values({
      issuer: 'fixture',
      subject: randomUUID(),
      display_name: 'Fixture',
      email: 'video@example.invalid',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: courseId } = await db
    .insertInto('courses')
    .values({ owner_id: owner })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: version } = await db
    .insertInto('course_versions')
    .values({ course_id: courseId, revision: 1, title: 'Draft' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: section } = await db
    .insertInto('course_sections')
    .values({ version_id: version, position: 1, title: 'Section' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: lesson } = await db
    .insertInto('lessons')
    .values({ course_id: courseId })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { owner, courseId, version, section, lesson };
}
async function video(db, { owner, courseId, version, section, lesson }) {
  const profileVersion = 'hls-r1-v1';
  const { id: videoId } = await db
    .insertInto('videos')
    .values({
      lesson_id: lesson,
      created_by: owner,
      profile_version: profileVersion,
      state: 'UPLOADING',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('lesson_versions')
    .values({
      course_id: courseId,
      version_id: version,
      section_id: section,
      lesson_id: lesson,
      video_id: videoId,
      title: 'Lesson',
      position: 1,
    })
    .execute();
  return { videoId, profileVersion };
}
export async function source(db) {
  const context = await course(db);
  const { owner, courseId, version } = context;
  await db.insertInto('user_roles').values({ user_id: owner, role_code: 'INSTRUCTOR' }).execute();
  const { videoId, profileVersion } = await video(db, context);
  const uploadSessionId = randomUUID();
  const correlationId = randomUUID();
  const objectKey = 'incoming/videos/' + videoId + '/' + uploadSessionId + '/source';
  const bucket = 'elearn-source';
  await db
    .insertInto('upload_sessions')
    .values({
      id: uploadSessionId,
      video_id: videoId,
      version_id: version,
      initiated_by: owner,
      bucket,
      object_key: objectKey,
      multipart_id: randomUUID(),
      file_name: 'video.mp4',
      content_type: 'video/mp4',
      size_bytes: 128,
      part_bytes: 5242880,
      file_digest: 'a'.repeat(64),
      correlation_id: correlationId,
      state: 'COMPLETING',
      expires_at: new Date(Date.now() + 60000),
    })
    .execute();
  return {
    eventId: randomUUID(),
    eventType: 'video.source.verified',
    eventVersion: 1,
    courseId,
    videoId,
    uploadSessionId,
    profileVersion,
    correlationId,
    objectKey,
    bucket,
    fileSize: 128,
    contentType: 'video/mp4',
    createdAt: new Date().toISOString(),
  };
}

export function worker() {
  return { podUid: randomUUID(), imageDigest: 'sha256:' + 'b'.repeat(64), deadlineSeconds: 900 };
}

export async function exhaustedAttempts(db, command) {
  const { jobId, videoId } = command;
  await db
    .updateTable('video_processing_attempts')
    .set({ state: 'FAILED', finished_at: new Date() })
    .where('job_id', '=', jobId)
    .execute();
  for (const generation of [2, 3]) {
    const { id } = await db
      .insertInto('processing_commands')
      .values({ job_id: jobId, generation })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('outbox')
      .values({
        topic: command.commandType,
        dedupe_key: jobId + ':' + generation,
        command_id: id,
        payload: { ...command, commandId: id, generation },
        correlation_id: command.correlationId,
        sent_at: new Date(),
      })
      .execute();
    const pod = worker();
    await db
      .insertInto('video_processing_attempts')
      .values({
        job_id: jobId,
        generation,
        attempt_no: generation,
        cycle: 1,
        state: 'FAILED',
        finished_at: new Date(),
        pod_uid: pod.podUid,
        image_digest: pod.imageDigest,
        lease_until: new Date(),
        deadline_at: new Date(),
      })
      .execute();
  }
  await db
    .updateTable('video_processing_jobs')
    .set({ generation: 3 })
    .where('id', '=', jobId)
    .execute();
  return { jobId, videoId, attemptNo: 3, generation: 3 };
}
