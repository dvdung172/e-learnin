import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

async function checkIndexes(app) {
  const names = [
    'users_email',
    'by_role',
    'active_sessions',
    'app_sessions_oidc_sid',
    'owner_courses',
    'one_working_copy',
    'one_published',
    'catalog',
    'published_feed',
    'audit_target',
    'audit_trace',
    'requests_expiry',
  ];
  const { rows } = await app.query(
    `SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.relnamespace = 'elearn'::regnamespace AND i.indisvalid AND i.indisready
       AND c.relname = ANY($1::text[])`,
    [names],
  );
  assert.deepEqual(rows.map((row) => row.relname).sort(), names.sort());
}

async function checkConcurrentWrites(app, id) {
  const read = 'SELECT title, lock_version FROM elearn.course_versions WHERE id = $1';
  const write = `UPDATE elearn.course_versions SET title = $2, lock_version = lock_version + 1
    WHERE id = $1 AND state = 'DRAFT' AND lock_version = $3 RETURNING title, lock_version`;
  const clients = [];
  try {
    clients.push(await app.connect());
    clients.push(await app.connect());
    assert.notEqual(clients[0].processID, clients[1].processID);
    const snapshots = await Promise.all(clients.map((client) => client.query(read, [id])));
    const initial = snapshots[0].rows[0];
    assert.deepEqual(snapshots[1].rows[0], initial);
    const updates = await Promise.all(
      clients.map((client, i) => client.query(write, [id, 'Editor ' + i, initial.lock_version])),
    );
    assert.deepEqual(
      updates.map((result) => result.rowCount).sort((a, b) => a - b),
      [0, 1],
    );
    const [winner] = updates.flatMap((result) => result.rows);
    assert.equal(BigInt(winner.lock_version), BigInt(initial.lock_version) + 1n);
    assert.deepEqual((await clients[0].query(read, [id])).rows, [winner]);
  } finally {
    for (const client of clients) client.release();
  }
}

async function checkAudit(app, ids) {
  const trace = randomUUID();
  const client = await app.connect();
  try {
    await client.query('BEGIN');
    const change = await client.query(
      "UPDATE elearn.users SET status='LOCKED' WHERE id=$1 AND status='ACTIVE'",
      [ids.student1],
    );
    assert.equal(change.rowCount, 1);
    const entry = await client.query(
      `INSERT INTO elearn.audit_log(actor_id, action, target_type, target_id, reason, outcome, correlation_id)
       VALUES ($1, 'LOCK', 'USER', $2, 'Fixture rollback', 'SUCCESS', $3) RETURNING id`,
      [ids.admin1, ids.student1, trace],
    );
    await assert.rejects(
      client.query('DELETE FROM elearn.audit_log WHERE id=$1', [entry.rows[0].id]),
      {
        code: '42501',
      },
    );
  } finally {
    await client.query('ROLLBACK').finally(() => client.release());
  }
  const user = await app.query('SELECT status FROM elearn.users WHERE id=$1', [ids.student1]);
  assert.equal(user.rows[0].status, 'ACTIVE');
  const audit = await app.query('SELECT id FROM elearn.audit_log WHERE correlation_id=$1', [trace]);
  assert.equal(audit.rowCount, 0);
}

export async function checkSprint2Readiness(t, app, ids) {
  await t.test('identity, catalog and audit indexes are valid and ready', () => checkIndexes(app));
  await t.test('a lesson from a different course cannot join the published outline', async () => {
    const lesson = await app.query(
      'INSERT INTO elearn.lessons(course_id) VALUES ($1) RETURNING id',
      [ids.draft2],
    );
    await assert.rejects(
      app.query(
        `INSERT INTO elearn.lesson_versions(course_id, version_id, section_id, lesson_id, title, position)
         VALUES ($1, $2, $3, $4, 'Wrong course', 2)`,
        [ids.published, ids.publishedVersion, ids.section, lesson.rows[0].id],
      ),
      { code: '23503', constraint: 'lesson_versions_course_id_lesson_id_fkey' },
    );
  });
  await t.test('denied audit deletion rolls back the account change and its audit entry', () =>
    checkAudit(app, ids),
  );
  await t.test('only one editor can save the same draft revision across connections', () =>
    checkConcurrentWrites(app, ids.draftVersion1),
  );
}
