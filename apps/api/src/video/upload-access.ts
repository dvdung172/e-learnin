import type { DB } from '@elearn/persistence';
import type { Selectable, Transaction } from 'kysely';
import { ApiProblem } from '../http/problem.ts';
import { currentRoles } from '../identity/object-access.ts';

type Draft = { versionId: string; lessonId: string };
type Target = { sessionId: string; videoId: string; sha256: string; bucket: string };
type Denial = 'FORBIDDEN' | 'VIDEO_NOT_FOUND';
export type Session = Selectable<DB['upload_sessions']> & { videoState: string };

export async function lockDraft(
  trx: Transaction<DB>,
  actor: string,
  target: Draft,
  denial: Denial = 'FORBIDDEN',
): Promise<{ lockVersion: string; videoId: string | null }> {
  const roles = await currentRoles(trx, actor);
  if (!roles.has('INSTRUCTOR')) throw new ApiProblem('FORBIDDEN');
  const course = await trx
    .selectFrom('courses as c')
    .innerJoin('course_versions as cv', 'cv.course_id', 'c.id')
    .select('c.id')
    .where('cv.id', '=', target.versionId)
    .where('c.owner_id', '=', actor)
    .where('c.blocked_at', 'is', null)
    .forUpdate('c')
    .executeTakeFirst();
  if (!course) throw new ApiProblem(denial);
  const draft = await trx
    .selectFrom('course_versions')
    .select('lock_version')
    .where('id', '=', target.versionId)
    .where('course_id', '=', course.id)
    .where('state', '=', 'DRAFT')
    .forUpdate()
    .executeTakeFirst();
  if (!draft) throw new ApiProblem(denial);
  const lesson = await trx
    .selectFrom('lesson_versions')
    .select('video_id')
    .where('course_id', '=', course.id)
    .where('version_id', '=', target.versionId)
    .where('lesson_id', '=', target.lessonId)
    .forUpdate()
    .executeTakeFirst();
  if (!lesson) throw new ApiProblem(denial);
  return { lockVersion: draft.lock_version, videoId: lesson.video_id };
}

async function locate(trx: Transaction<DB>, target: Target): Promise<Draft> {
  const draft = await trx
    .selectFrom('upload_sessions as u')
    .innerJoin('videos as v', 'u.video_id', 'v.id')
    .select(['u.version_id as versionId', 'v.lesson_id as lessonId'])
    .where('u.id', '=', target.sessionId)
    .where('v.id', '=', target.videoId)
    .executeTakeFirst();
  if (!draft) throw new ApiProblem('VIDEO_NOT_FOUND');
  return draft;
}

export async function lockUpload(
  trx: Transaction<DB>,
  actor: string,
  target: Target,
  requestedDraft?: Draft,
): Promise<Session> {
  const denial = requestedDraft ? 'FORBIDDEN' : 'VIDEO_NOT_FOUND';
  const draft = requestedDraft ?? (await locate(trx, target));
  const lesson = await lockDraft(trx, actor, draft, denial);
  if (lesson.videoId !== target.videoId) throw new ApiProblem(denial);
  const row = await trx
    .selectFrom('videos as v')
    .innerJoin('upload_sessions as u', 'u.video_id', 'v.id')
    .selectAll('u')
    .select('v.state as videoState')
    .where('v.id', '=', target.videoId)
    .where('v.lesson_id', '=', draft.lessonId)
    .where('v.created_by', '=', actor)
    .where('v.cleanup', '=', 'LIVE')
    .where('u.id', '=', target.sessionId)
    .where('u.initiated_by', '=', actor)
    .where('u.version_id', '=', draft.versionId)
    .where('u.bucket', '=', target.bucket)
    .where((eb) =>
      eb.or([eb('u.state', '!=', 'VERIFIED'), eb('v.verified_upload_id', '=', target.sessionId)]),
    )
    .forUpdate(['v', 'u'])
    .executeTakeFirst();
  if (!row) throw new ApiProblem(denial);
  if (row.file_digest !== target.sha256) throw new ApiProblem('FILE_CHANGED');
  if (
    row.state !== 'VERIFIED' &&
    (row.videoState !== 'UPLOADING' ||
      !['OPEN', 'COMPLETING'].includes(row.state) ||
      row.expires_at <= new Date())
  )
    throw new ApiProblem('UPLOAD_EXPIRED');
  return row;
}
