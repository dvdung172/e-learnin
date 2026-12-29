import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

const draft = "INSERT INTO elearn.course_versions(course_id,revision,title) VALUES ($1,$2,'Draft')";
const attempt = `
  INSERT INTO elearn.video_processing_attempts
    (job_id, attempt_no, generation, cycle, pod_uid, state, lease_until, deadline_at, image_digest)
  VALUES ($1, $2, $2, 1, $3, 'RUNNING', now() + interval '90 seconds', now() + interval '1 hour', 'fixture')
`;

async function assertBlocked(observer, blocked, blocker) {
  for (let check = 0; check < 50; check++) {
    const {
      rows: [row],
    } = await observer.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS blocked', [
      blocker,
      blocked,
    ]);
    if (row.blocked) return;
    await setTimeout(20);
  }
  assert.fail('Expected competing PostgreSQL transaction to wait for the first connection.');
}

async function race(app, observer, options) {
  const first = await app.connect();
  const second = await app.connect().catch((error) => {
    first.release();
    throw error;
  });
  let secondWrite;
  try {
    await first.query('BEGIN');
    await first.query(options.statement, options.firstValues);
    await second.query('BEGIN');
    secondWrite = second.query(options.statement, options.secondValues).then(
      () => null,
      (error) => error,
    );
    await assertBlocked(observer, second.processID, first.processID);
    if (options.commitFirst) {
      await first.query('COMMIT');
      const error = await secondWrite;
      assert.equal(error?.code, '23505');
      assert.equal(error.constraint, options.constraint);
    } else {
      await first.query('ROLLBACK');
      assert.equal(await secondWrite, null);
      await second.query('COMMIT');
    }
  } finally {
    first.release(true);
    await secondWrite;
    second.release(true);
  }
}

async function createCourse(app) {
  const subject = randomUUID();
  const user = await app.query(
    "INSERT INTO elearn.users(issuer,subject,email,display_name) VALUES ('test',$1,'fixture@example.invalid','Fixture') RETURNING id",
    [subject],
  );
  const course = await app.query('INSERT INTO elearn.courses(owner_id) VALUES ($1) RETURNING id', [
    user.rows[0].id,
  ]);
  return { ownerId: user.rows[0].id, courseId: course.rows[0].id };
}

export async function checkDraftRace(app, admin) {
  for (const commitFirst of [true, false]) {
    const { courseId } = await createCourse(app);
    const firstRevision = commitFirst ? 1 : 2;
    const secondRevision = commitFirst ? 2 : 1;
    await race(app, admin, {
      statement: draft,
      firstValues: [courseId, firstRevision],
      secondValues: [courseId, secondRevision],
      constraint: 'one_working_copy',
      commitFirst,
    });
    const rows = await app.query('SELECT revision FROM elearn.course_versions WHERE course_id=$1', [
      courseId,
    ]);
    assert.deepEqual(rows.rows, [{ revision: commitFirst ? firstRevision : secondRevision }]);
  }
}

export async function checkAttemptRace(app, admin) {
  const { ownerId, courseId } = await createCourse(app);
  const lesson = await app.query('INSERT INTO elearn.lessons(course_id) VALUES ($1) RETURNING id', [
    courseId,
  ]);
  const video = await app.query(
    "INSERT INTO elearn.videos(lesson_id,created_by,profile_version) VALUES ($1,$2,'test') RETURNING id",
    [lesson.rows[0].id, ownerId],
  );
  const job = await app.query(
    "INSERT INTO elearn.video_processing_jobs(video_id,profile_version) VALUES ($1,'test') RETURNING id",
    [video.rows[0].id],
  );
  const jobId = job.rows[0].id;
  await app.query(
    'INSERT INTO elearn.processing_commands(job_id,generation) VALUES ($1,1),($1,2)',
    [jobId],
  );
  await race(app, admin, {
    statement: attempt,
    firstValues: [jobId, 1, randomUUID()],
    secondValues: [jobId, 2, randomUUID()],
    constraint: 'active_attempt',
    commitFirst: true,
  });
  const rows = await app.query(
    'SELECT attempt_no FROM elearn.video_processing_attempts WHERE job_id=$1',
    [jobId],
  );
  assert.deepEqual(rows.rows, [{ attempt_no: 1 }]);
}
