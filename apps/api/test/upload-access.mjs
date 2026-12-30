import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { currentRoles } from '../dist/identity/object-access.js';
import { verifyObject } from '@elearn/video';
import { course } from '../../../tests/integration/source.mjs';
import { complete, sign, startUpload } from '../dist/video/upload.js';

const sha256 = 'a'.repeat(64);
const sizeBytes = 128;

async function draft(db) {
  const row = await course(db);
  await db
    .insertInto('user_roles')
    .values({ user_id: row.owner, role_code: 'INSTRUCTOR' })
    .execute();
  await db
    .insertInto('lesson_versions')
    .values({
      course_id: row.courseId,
      version_id: row.version,
      section_id: row.section,
      lesson_id: row.lesson,
      title: 'Upload',
      position: 1,
    })
    .execute();
  return row;
}

function request({ lesson, version }) {
  return {
    body: {
      lessonId: lesson,
      versionId: version,
      fileName: 'clip.mp4',
      contentType: 'video/mp4',
      sizeBytes,
      sha256,
    },
    etag: '"1"',
    key: randomUUID(),
    correlationId: randomUUID(),
  };
}

function storage(t) {
  return {
    source: 'elearn-source',
    initiate: t.mock.fn(async () => randomUUID()),
    abort: t.mock.fn(async () => undefined),
    part: t.mock.fn(async () => 'https://storage.example.invalid'),
    complete: t.mock.fn(async () => undefined),
    head: t.mock.fn(async () => ({ size: sizeBytes, etag: 'fixture' })),
  };
}

async function state(db) {
  const tables = [
    'videos',
    'upload_sessions',
    'upload_parts',
    'api_requests',
    'lesson_versions',
    'course_versions',
    'video_processing_jobs',
    'outbox',
  ];
  return Promise.all(
    tables.map(async (table) => {
      const rows = await db.selectFrom(table).selectAll().execute();
      return rows.map((row) => JSON.stringify(row)).sort();
    }),
  );
}

function actions(ctx, { videoId, sessionId }) {
  const parts = [{ partNo: 1, sizeBytes, sha256 }];
  const key = randomUUID();
  return {
    sign: () => sign(ctx, videoId, { sessionId, fileSha256: sha256, parts }),
    complete: () => complete(ctx, videoId, { sessionId, partCount: 1, sha256 }, key),
  };
}

async function checkDenied(ctx, input, ticket) {
  const before = await state(ctx.db);
  const calls = () =>
    ['initiate', 'part', 'complete', 'head'].map((key) => ctx.store[key].mock.callCount());
  const initial = calls();
  await assert.rejects(startUpload(ctx, input), { code: 'FORBIDDEN' });
  const attempt = actions(ctx, ticket);
  for (const run of [attempt.sign, attempt.complete]) {
    await assert.rejects(run(), (error) => ['FORBIDDEN', 'VIDEO_NOT_FOUND'].includes(error.code));
  }
  assert.deepEqual(calls(), initial);
  assert.deepEqual(await state(ctx.db), before);
}

async function checkSwaps(t, db) {
  const first = await draft(db);
  const second = await draft(db);
  const ctx = { db, store: storage(t), actor: first.owner };
  const other = { ...ctx, actor: second.owner };
  const a = await startUpload(ctx, request(first));
  const b = await startUpload(other, request(second));
  await checkDenied(ctx, request(second), b);
  await checkDenied(ctx, request({ ...first, lesson: second.lesson }), {
    ...a,
    sessionId: b.sessionId,
  });
  await checkDenied(ctx, request({ ...second, lesson: first.lesson }), {
    ...b,
    sessionId: a.sessionId,
  });
}

async function revoke(db, row, kind) {
  if (kind === 'blocked')
    return db
      .updateTable('courses')
      .set({ blocked_at: new Date() })
      .where('id', '=', row.courseId)
      .execute();
  if (kind === 'locked')
    return db.updateTable('users').set({ status: 'LOCKED' }).where('id', '=', row.owner).execute();
  if (kind === 'submitted')
    return db
      .updateTable('course_versions')
      .set({ state: 'IN_REVIEW' })
      .where('id', '=', row.version)
      .execute();
  if (kind === 'transferred') {
    const next = await course(db);
    return db
      .updateTable('courses')
      .set({ owner_id: next.owner })
      .where('id', '=', row.courseId)
      .execute();
  }
  await db.insertInto('user_roles').values({ user_id: row.owner, role_code: 'ADMIN' }).execute();
  return db
    .deleteFrom('user_roles')
    .where('user_id', '=', row.owner)
    .where('role_code', '=', 'INSTRUCTOR')
    .execute();
}

async function checkReplay(t, db, kind) {
  const row = await draft(db);
  const ctx = { db, store: storage(t), actor: row.owner };
  const input = request(row);
  const ticket = await startUpload(ctx, input);
  assert.deepEqual(await startUpload(ctx, input), ticket);
  await actions(ctx, ticket).sign();
  await revoke(db, row, kind);
  await checkDenied(ctx, input, ticket);
}

async function checkReservationRace(t, db) {
  const row = await draft(db);
  const store = storage(t);
  store.initiate.mock.mockImplementation(async () => {
    await revoke(db, row, 'role');
    return randomUUID();
  });
  const before = await state(db);
  await assert.rejects(startUpload({ db, store, actor: row.owner }, request(row)), {
    code: 'FORBIDDEN',
  });
  assert.equal(store.abort.mock.callCount(), 1);
  assert.deepEqual(await state(db), before);
}

async function checkSigningRace(t, db) {
  const row = await draft(db);
  const ctx = { db, store: storage(t), actor: row.owner };
  const ticket = await startUpload(ctx, request(row));
  const before = await state(db);
  ctx.store.part.mock.mockImplementation(async () => {
    await revoke(db, row, 'locked');
    return 'https://storage.example.invalid';
  });
  await assert.rejects(actions(ctx, ticket).sign(), { code: 'FORBIDDEN' });
  assert.equal(ctx.store.part.mock.callCount(), 1);
  assert.deepEqual(await state(db), before);
}

async function checkCompletionReplay(t, db) {
  const row = await draft(db);
  const ctx = { db, store: storage(t), actor: row.owner };
  const ticket = await startUpload(ctx, request(row));
  const attempt = actions(ctx, ticket);
  await assert.rejects(attempt.complete(), { code: 'MISSING_PARTS' });
  await attempt.sign();
  ctx.store.complete.mock.mockImplementationOnce(async () => {
    throw new Error('MISSING_PARTS');
  });
  await assert.rejects(attempt.complete(), { code: 'MISSING_PARTS' });
  const granted = await attempt.complete();
  assert.equal(granted.state, 'UPLOADED');
  const saved = await state(db);
  assert.deepEqual(await attempt.complete(), granted);
  const upload = await db
    .selectFrom('upload_sessions')
    .select('object_key')
    .where('id', '=', ticket.sessionId)
    .executeTakeFirstOrThrow();
  await verifyObject(db, ctx.store, upload.object_key);
  await revoke(db, row, 'role');
  await assert.rejects(attempt.complete(), { code: 'FORBIDDEN' });
  assert.equal(ctx.store.complete.mock.callCount(), 2);
  assert.deepEqual(await state(db), saved);
}

async function checkCompletionRace(t, db, kind) {
  const row = await draft(db);
  const ctx = { db, store: storage(t), actor: row.owner };
  const ticket = await startUpload(ctx, request(row));
  const attempt = actions(ctx, ticket);
  await attempt.sign();
  let before;
  ctx.store.head.mock.mockImplementation(async () => {
    await revoke(db, row, kind);
    before = await state(db);
    return { size: sizeBytes, etag: 'fixture' };
  });
  await assert.rejects(attempt.complete(), { code: 'FORBIDDEN' });
  assert.equal(ctx.store.head.mock.callCount(), 1);
  assert.deepEqual(await state(db), before);
  const video = await db
    .selectFrom('videos')
    .select('state')
    .where('id', '=', ticket.videoId)
    .executeTakeFirstOrThrow();
  assert.equal(video.state, 'UPLOADING');
}

async function checkAccessLocks(db) {
  const { owner } = await draft(db);
  await db.transaction().execute(async (trx) => {
    assert.deepEqual(await currentRoles(trx, owner), new Set(['INSTRUCTOR']));
    for (const [table, column] of [
      ['users', 'id'],
      ['user_roles', 'user_id'],
    ]) {
      await assert.rejects(
        db
          .selectFrom(table)
          .select(column)
          .where(column, '=', owner)
          .forUpdate()
          .noWait()
          .execute(),
        { code: '55P03' },
      );
    }
  });
  await db.deleteFrom('user_roles').where('user_id', '=', owner).execute();
  await db.transaction().execute(async (trx) => {
    assert.equal((await currentRoles(trx, owner)).size, 0);
  });
}

export async function checkUploadAccess(t, db) {
  await t.test('holds current account and role locks until the transaction ends', () =>
    checkAccessLocks(db),
  );
  await t.test('does not release part URLs after an account lock during signing', (child) =>
    checkSigningRace(child, db),
  );
  await t.test(
    'replays completion only while authorized and never schedules duplicate processing',
    (child) => checkCompletionReplay(child, db),
  );
  for (const kind of ['role', 'blocked', 'submitted']) {
    await t.test(
      'does not schedule processing after a change during source verification: ' + kind,
      (child) => checkCompletionRace(child, db, kind),
    );
  }
  await t.test('rejects swapped course, lesson, video and upload session identifiers', (child) =>
    checkSwaps(child, db),
  );
  for (const kind of ['role', 'locked', 'blocked', 'submitted', 'transferred']) {
    await t.test(
      'rechecks reservation replay, signing and completion after change: ' + kind,
      (child) => checkReplay(child, db, kind),
    );
  }
  await t.test('aborts a reservation if teaching access is revoked during initiation', (child) =>
    checkReservationRace(child, db),
  );
}
