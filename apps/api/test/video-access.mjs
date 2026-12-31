import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { actor, readyVideo, startVideoApi } from './video-access-fixture.mjs';

async function learningData(pool) {
  const progress = await pool.query(
    'SELECT * FROM elearn.lesson_progress ORDER BY user_id, lesson_id',
  );
  const requests = await pool.query(
    "SELECT * FROM elearn.api_requests WHERE operation LIKE 'playback:%' ORDER BY actor_id,operation,request_key",
  );
  return { progress: progress.rows, requests: requests.rows };
}

function denied(result, expected, code) {
  assert.equal(result.statusCode, expected);
  assert.equal(result.json().code, code);
  assert.equal(result.headers['set-cookie'], undefined);
  assert.equal(result.headers['cache-control'], 'no-store');
  assert(!/manifestUrl|playbackId|master\.m3u8|videoId|objectKey/.test(result.body));
}

function access(server, pool) {
  async function playback(user, item, options = {}) {
    const { mode = 'PREVIEW', expected = 403, key = randomUUID() } = options;
    const snapshot = await learningData(pool);
    const result = await server.inject({
      method: 'POST',
      url: '/api/v1/lessons/' + item.lesson + '/playback',
      headers: { ...user.headers, 'idempotency-key': key },
      payload: { versionId: item.version, mode },
    });
    if (expected !== 200 || mode === 'PREVIEW')
      assert.deepEqual(await learningData(pool), snapshot);
    if (expected !== 200) {
      const code = { 401: 'SESSION_EXPIRED', 403: 'NO_ACCESS', 409: 'IDEMPOTENCY_CONFLICT' };
      denied(result, expected, code[expected]);
      return;
    }
    assert.equal(result.statusCode, 200);
    const body = result.json();
    assert.equal(body.videoId, item.video);
    assert(body.manifestUrl === item.manifest);
    assert(result.cookies.some(({ name, httpOnly }) => name === 'elearn_media' && httpOnly));
    if (mode === 'LEARN') assert(body.playbackId);
    else assert.equal(body.playbackId, undefined);
    return body.playbackId;
  }

  async function status(user, item, expected = 404) {
    const result = await server.inject({
      url: '/api/v1/videos/' + item.video + '/status',
      headers: user.headers,
    });
    if (expected !== 200)
      return denied(result, expected, expected === 401 ? 'SESSION_EXPIRED' : 'VIDEO_NOT_FOUND');
    assert.equal(result.statusCode, 200);
    assert.equal(result.json().videoId, item.video);
    assert.equal(result.json().confirmedBytes, 128);
    assert(!/objectKey|manifestUrl|master\.m3u8/.test(result.body));
  }
  return { playback, status };
}

async function owners(pool, { status, playback }, item, other) {
  const { owner } = item;
  const operator = await actor(pool, 'OPERATOR');
  const admin = await actor(pool, 'ADMIN');
  await status(owner, item, 200);
  await playback(owner, item, { expected: 200 });
  await status(operator, item, 200);
  await playback(operator, item);
  for (const outsider of [admin, other.owner]) {
    await status(outsider, item);
    await playback(outsider, item);
  }
  await playback(owner, { ...item, lesson: other.lesson });
  await playback(owner, { ...item, version: other.version });
  await pool.query("DELETE FROM elearn.user_roles WHERE user_id=$1 AND role_code='INSTRUCTOR'", [
    owner.id,
  ]);
  await status(owner, item);
  await playback(owner, item);
  await pool.query("INSERT INTO elearn.user_roles VALUES ($1,'INSTRUCTOR')", [owner.id]);
  await pool.query("UPDATE elearn.users SET status='LOCKED' WHERE id=$1", [owner.id]);
  await status(owner, item, 401);
  await playback(owner, item, { expected: 401 });
  await pool.query("UPDATE elearn.users SET status='ACTIVE' WHERE id=$1", [owner.id]);
}

async function reviewers(pool, { status, playback }, item, other) {
  const reviewer = await actor(pool, 'REVIEWER');
  const alternate = await actor(pool, 'REVIEWER');
  await pool.query("UPDATE elearn.course_versions SET state='IN_REVIEW' WHERE id=$1", [
    item.version,
  ]);
  await pool.query(
    'INSERT INTO elearn.course_reviews(version_id,submitted_by,reviewer_id) VALUES ($1,$2,$3)',
    [item.version, item.owner.id, reviewer.id],
  );
  await status(reviewer, item, 200);
  await playback(reviewer, item, { expected: 200 });
  await status(reviewer, other);
  await playback(reviewer, other);
  await status(alternate, item);
  await playback(alternate, item);
  await pool.query('UPDATE elearn.lesson_versions SET video_id=NULL WHERE version_id=$1', [
    item.version,
  ]);
  await status(reviewer, item);
  await playback(reviewer, item);
  await pool.query('UPDATE elearn.lesson_versions SET video_id=$2 WHERE version_id=$1', [
    item.version,
    item.video,
  ]);
  await pool.query('UPDATE elearn.course_reviews SET reviewer_id=$2 WHERE version_id=$1', [
    item.version,
    alternate.id,
  ]);
  await status(reviewer, item);
  await playback(reviewer, item);
  await status(alternate, item, 200);
  await pool.query(
    "UPDATE elearn.course_reviews SET state='WITHDRAWN',decided_at=now() WHERE version_id=$1",
    [item.version],
  );
  await status(alternate, item);
  await playback(alternate, item);
}

async function learners(pool, { status, playback }, item, other) {
  const student = await actor(pool, 'STUDENT');
  const learn = { mode: 'LEARN', key: randomUUID() };
  await pool.query('INSERT INTO elearn.enrollments(user_id,course_id) VALUES ($1,$2)', [
    student.id,
    item.course,
  ]);
  await playback(student, item, learn);
  await pool.query(
    "UPDATE elearn.course_versions SET state='PUBLISHED',published_at=now() WHERE id IN ($1,$2)",
    [item.version, other.version],
  );
  await playback(student, other, learn);
  await playback(student, { ...item, lesson: other.lesson }, learn);
  await playback(student, { ...item, version: other.version }, learn);
  await status(student, item);
  await playback(student, item);
  const granted = { ...learn, expected: 200 };
  const initial = await playback(student, item, granted);
  assert.equal(await playback(student, item, granted), initial);
  const newer = { ...granted, key: randomUUID() };
  assert.notEqual(await playback(student, item, newer), initial);
  await playback(student, item, { ...learn, expected: 409 });
  await pool.query('UPDATE elearn.enrollments SET revoked_at=now() WHERE user_id=$1', [student.id]);
  await playback(student, item, learn);
  await playback(student, item, { mode: 'LEARN' });
  await playback(student, item, { mode: 'LEARN', key: newer.key });
  await pool.query('UPDATE elearn.enrollments SET revoked_at=NULL WHERE user_id=$1', [student.id]);
  await pool.query('UPDATE elearn.courses SET blocked_at=now() WHERE id=$1', [item.course]);
  await playback(student, item, learn);
  await status(item.owner, item);
  await playback(item.owner, item);
  await pool.query('UPDATE elearn.courses SET blocked_at=NULL WHERE id=$1', [item.course]);
  await pool.query("UPDATE elearn.course_versions SET state='ARCHIVED' WHERE id=$1", [
    item.version,
  ]);
  await playback(student, item, learn);
  await status(item.owner, item);
  await playback(item.owner, item);
}

async function reusedVideo(pool, { status, playback }, item) {
  const reviewer = await actor(pool, 'REVIEWER');
  const version = randomUUID();
  const section = randomUUID();
  await pool.query(
    "INSERT INTO elearn.course_versions(id,course_id,revision,title,state) VALUES ($1,$2,2,'Revision','IN_REVIEW')",
    [version, item.course],
  );
  await pool.query(
    "INSERT INTO elearn.course_sections(id,version_id,title,position) VALUES ($1,$2,'Section',1)",
    [section, version],
  );
  await pool.query(
    `INSERT INTO elearn.lesson_versions(course_id,version_id,section_id,lesson_id,video_id,title,position)
      VALUES ($1,$2,$3,$4,$5,'Lesson',1)`,
    [item.course, version, section, item.lesson, item.video],
  );
  await pool.query(
    'INSERT INTO elearn.course_reviews(version_id,submitted_by,reviewer_id) VALUES ($1,$2,$3)',
    [version, item.owner.id, reviewer.id],
  );
  const revision = { ...item, version };
  await status(reviewer, revision, 200);
  await playback(reviewer, revision, { expected: 200 });
  await playback(reviewer, item);
  await pool.query("UPDATE elearn.videos SET cleanup='PENDING' WHERE id=$1", [item.video]);
  await status(reviewer, revision);
  await playback(reviewer, revision);
}

export async function checkVideoAccess(t, pool, appConfig) {
  const { db, server } = await startVideoApi(t, appConfig);
  const api = access(server, pool);
  const item = await readyVideo(db, pool);
  const other = await readyVideo(db, pool);
  await t.test('owner, operator, unrelated roles, mismatched IDs, role loss and account lock', () =>
    owners(pool, api, item, other),
  );
  await t.test('only an open assignment on the current video grants review access', () =>
    reviewers(pool, api, item, other),
  );
  await t.test('enrollment, publication and blocks are rechecked even on replay', () =>
    learners(pool, api, item, other),
  );
  await t.test('reused video follows the assigned revision until cleanup starts', () =>
    reusedVideo(pool, api, item),
  );
}
