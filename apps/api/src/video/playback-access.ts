import type { DB } from '@elearn/persistence';
import type { Selectable, Transaction } from 'kysely';
import { ApiProblem } from '../http/problem.ts';
import { currentRoles } from '../identity/object-access.ts';

type Target =
  | { mode: 'STATUS'; videoId: string }
  | { mode: 'PREVIEW' | 'LEARN'; versionId: string; lessonId: string };
type Course = { courseId: string; ownerId: string; lessonId: string };
type Selected = Pick<
  Selectable<DB['videos']>,
  'id' | 'state' | 'profile_version' | 'duration_ms' | 'updated_at' | 'verified_upload_id'
> & { courseId: string };
const visibleVersions = ['DRAFT', 'IN_REVIEW', 'RETURNED', 'APPROVED', 'PUBLISHED'];

async function lockCourse(trx: Transaction<DB>, target: Target) {
  const courses = trx
    .selectFrom('courses as c')
    .innerJoin('lessons as l', 'l.course_id', 'c.id')
    .select(['c.id as courseId', 'c.owner_id as ownerId', 'l.id as lessonId'])
    .where('c.blocked_at', 'is', null)
    .forShare('c');
  if (target.mode === 'STATUS') {
    return courses
      .innerJoin('videos as v', 'v.lesson_id', 'l.id')
      .where('v.id', '=', target.videoId)
      .executeTakeFirst();
  }
  return courses.where('l.id', '=', target.lessonId).executeTakeFirst();
}

async function assigned(trx: Transaction<DB>, actor: string, owner: string, version: string) {
  if (owner === actor) return false;
  const review = await trx
    .selectFrom('course_reviews')
    .select('id')
    .where('version_id', '=', version)
    .where('submitted_by', '=', owner)
    .where('reviewer_id', '=', actor)
    .where('state', '=', 'OPEN')
    .forShare()
    .executeTakeFirst();
  return Boolean(review);
}

async function requireEnrollment(trx: Transaction<DB>, actor: string, courseId: string) {
  const enrollment = await trx
    .selectFrom('enrollments')
    .select('user_id')
    .where('user_id', '=', actor)
    .where('course_id', '=', courseId)
    .where('revoked_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!enrollment) throw new ApiProblem('NO_ACCESS');
}

function lockVersion(trx: Transaction<DB>, course: Course, target: Target, needsReview: boolean) {
  let versions = trx
    .selectFrom('course_versions as cv')
    .select('cv.id')
    .where('cv.course_id', '=', course.courseId)
    .where('cv.state', 'in', visibleVersions)
    .forShare('cv');
  if (needsReview) versions = versions.where('cv.state', '=', 'IN_REVIEW');
  if (target.mode === 'LEARN') versions = versions.where('cv.state', '=', 'PUBLISHED');
  if (target.mode === 'STATUS') {
    return versions
      .innerJoin('lesson_versions as lv', 'lv.version_id', 'cv.id')
      .where('lv.lesson_id', '=', course.lessonId)
      .where('lv.video_id', '=', target.videoId)
      .orderBy('cv.revision', 'desc')
      .limit(1)
      .executeTakeFirst();
  }
  return versions.where('cv.id', '=', target.versionId).executeTakeFirst();
}

async function selectedVideo(trx: Transaction<DB>, course: Course, version: string) {
  return trx
    .selectFrom('lesson_versions as lv')
    .innerJoin('lessons as l', 'l.id', 'lv.lesson_id')
    .select('lv.video_id')
    .where('l.course_id', '=', course.courseId)
    .where('lv.course_id', '=', course.courseId)
    .where('lv.version_id', '=', version)
    .where('lv.lesson_id', '=', course.lessonId)
    .forShare()
    .executeTakeFirst();
}

export function accessPath(
  roles: ReadonlySet<string>,
  mode: Target['mode'],
  isOwner: boolean,
): 'student' | 'operator' | 'owner' | 'reviewer' | undefined {
  if (mode === 'LEARN') return roles.has('STUDENT') ? 'student' : undefined;
  if (mode === 'STATUS' && roles.has('OPERATOR')) return 'operator';
  if (isOwner && roles.has('INSTRUCTOR')) return 'owner';
  if (!isOwner && roles.has('REVIEWER')) return 'reviewer';
  return undefined;
}

function denied(target: Target) {
  return new ApiProblem(target.mode === 'STATUS' ? 'VIDEO_NOT_FOUND' : 'NO_ACCESS');
}

async function authorizeVersion(trx: Transaction<DB>, actor: string, target: Target) {
  const roles = await currentRoles(trx, actor);
  const course = await lockCourse(trx, target);
  if (!course) throw denied(target);
  const path = accessPath(roles, target.mode, actor === course.ownerId);
  if (!path) throw denied(target);
  const needsReview = path === 'reviewer';
  const version = await lockVersion(trx, course, target, needsReview);
  if (!version) throw denied(target);
  if (needsReview && !(await assigned(trx, actor, course.ownerId, version.id)))
    throw denied(target);
  return { course, version };
}

export async function videoAccess(
  trx: Transaction<DB>,
  actor: string,
  target: Target,
): Promise<Selected> {
  const { course, version } = await authorizeVersion(trx, actor, target);
  const link = await selectedVideo(trx, course, version.id);
  if (!link?.video_id) throw denied(target);
  if (target.mode === 'STATUS' && target.videoId !== link.video_id) throw denied(target);
  const video = await trx
    .selectFrom('videos')
    .select(['id', 'state', 'profile_version', 'duration_ms', 'updated_at', 'verified_upload_id'])
    .where('id', '=', link.video_id)
    .where('lesson_id', '=', course.lessonId)
    .where('cleanup', '=', 'LIVE')
    .forShare()
    .executeTakeFirst();
  if (!video) throw denied(target);
  if (target.mode === 'LEARN') await requireEnrollment(trx, actor, course.courseId);
  return { ...video, courseId: course.courseId };
}
