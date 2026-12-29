import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { encode } from '../../apps/media-job/dist/encode.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { publish } from '../../packages/messaging/dist/index.js';
import { relayOne } from '../../apps/background/dist/index.js';

import { scanner } from '../../packages/video/test/local.mjs';
import { verifyObject } from '../../packages/video/dist/index.js';
import { origin, fixture, random } from './fixture.mjs';
async function lesson(page, draft) {
  await page.getByLabel('Mã bài học').fill(draft.lesson);
  await page.getByLabel('Mã bản nội dung').fill(draft.version);
}
async function upload({ page, draft }) {
  const data = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1280x720:rate=30',
      '-t',
      '6',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-f',
      'mp4',
      '-movflags',
      'frag_keyframe+empty_moov',
      'pipe:1',
    ],
    { maxBuffer: 8000000 },
  );
  await page.goto(origin + '/upload');
  await lesson(page, draft);
  await page.getByLabel('ETag').fill('"1"');
  await page
    .getByLabel('Tệp video')
    .setInputFiles({ name: 'sample.mp4', mimeType: 'video/mp4', buffer: data });
  const codes = [];
  page.on('response', (res) => {
    codes.push([new URL(res.url()).pathname.split('/').at(-1), res.status()]);
  });
  await page.getByRole('button', { name: 'Tải video lên' }).click();
  await page.waitForURL('**/status?videoId=*').catch(async () => {
    throw new Error(
      JSON.stringify(codes.slice(-6)) + ' ' + (await page.getByRole('alert').allTextContents()),
    );
  });
  return new URL(page.url()).searchParams.get('videoId');
}

async function job(t, ctx, port) {
  const { db, queue, store, internal, credential } = ctx;
  const upload = await db
    .selectFrom('upload_sessions')
    .select('object_key')
    .executeTakeFirstOrThrow();
  const info = await store.head(upload.object_key);
  const commandId = await verifyObject(db, store, upload.object_key, {
    action: 'CompleteMultipartUpload',
    bucket: store.source,
    object: { key: upload.object_key, size: info.size, eTag: info.etag },
  });
  assert.equal(
    (await db.selectFrom('processing_commands').select('id').executeTakeFirstOrThrow()).id,
    commandId,
  );
  assert.equal(await relayOne(db, (data) => publish(queue.broker, data), queue.log), 'CONFIRMED');
  const child = spawn(process.execPath, ['apps/media-job/dist/main.js'], {
    env: {
      PATH: process.env.PATH,
      ...queue.env,
      CLAMD_PORT: port,
      POD_CREDENTIAL: credential,
      PROCESSING_ORIGIN: internal,
    },
    timeout: 120000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const started = Promise.withResolvers();
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
    if (output.includes('video.encoding')) started.resolve(true);
  });
  const exit = once(child, 'exit');
  const encoding = await Promise.race([started.promise, exit.then(() => false)]);
  if (encoding) {
    const response = await ctx.page.request.get(origin + '/api/v1/me', { timeout: 3000 });
    assert.equal(response.status(), 200);
    assert.equal(child.exitCode, null);
  }
  const [code] = await exit;
  t.diagnostic(output);
  assert.equal(code, 0);
  assert.ok(encoding);
}
async function replay({ db, credential, internal }) {
  const rows = await db
    .selectFrom('video_processing_attempts')
    .select(['job_id', 'attempt_no', 'generation', 'report_digest', 'state'])
    .execute();
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.equal(row.state, 'SUCCEEDED');
  const url =
    internal + '/internal/v1/jobs/' + row.job_id + '/attempts/' + row.attempt_no + '/finish';
  async function send(token, reportDigest, generation = row.generation) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ reportDigest, generation }),
    });
    await response.body.cancel();
    return response.status;
  }
  assert.equal(await send(random(), row.report_digest), 403);
  assert.equal(await send(credential, random()), 409);
  assert.equal(await send(credential, row.report_digest, row.generation + 1), 409);
  assert.equal(await send(credential, row.report_digest), 200);
  assert.equal(
    (
      await db
        .selectFrom('video_history')
        .select('video_id')
        .where('to_state', '=', 'COMPLETED')
        .execute()
    ).length,
    1,
  );
}
async function checkAccess(page, master) {
  const url = origin + master;
  const cover = await page.request.get(url.replace('master.m3u8', 'cover.jpg'));
  assert.equal(cover.status(), 200);
  assert.equal(cover.headers()['content-type'], 'image/jpeg');
  assert.equal((await page.request.head(url)).status(), 200);
  assert.equal((await page.request.get(url, { headers: { Range: 'bytes=5-1' } })).status(), 416);
  assert.equal((await fetch(url)).status, 403);
  const cookie = (await page.context().cookies(url)).find((item) => item.name === 'elearn_media');
  assert.ok(cookie.httpOnly);
  const headers = { cookie: 'elearn_media=' + cookie.value };
  assert.equal((await fetch(url.replace(/[/]1[/]master/, '/2/master'), { headers })).status, 403);
}
async function playback({ page, draft, media, db }, id) {
  const rows = await db
    .selectFrom('video_assets')
    .select(['height', 'kind', 'object_key'])
    .where(
      'job_id',
      'in',
      db.selectFrom('video_processing_jobs').select('id').where('video_id', '=', id),
    )
    .execute();
  assert.deepEqual(
    rows
      .filter((row) => row.kind === 'VARIANT')
      .map((row) => row.height)
      .sort(),
    [360, 480, 720],
  );
  assert.equal(rows.filter((row) => row.kind === 'THUMBNAIL').length, 1);
  const master = '/' + rows.find((row) => row.kind === 'MASTER').object_key;
  await page.goto(origin + '/player');
  await lesson(page, draft);
  await page.getByRole('button', { name: 'Mở video' }).click();
  const video = page.locator('video');
  await video.evaluate(
    async (element) => {
      element.muted = true;
      await element.play();
    },
    {},
    { timeout: 10000 },
  );
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5);
  for (const method of ['GET', 'HEAD']) {
    assert.equal(
      (await media(new Request(origin + master, { method, headers: { Range: 'bytes=0-1' } })))
        .status,
      403,
    );
  }
  assert.equal(
    (await page.request.get(origin + master, { headers: { Range: 'bytes=0-1' } })).status(),
    206,
  );
  await checkAccess(page, master);
  assert.equal((await media(new Request(origin + '/reports/secret'))).status, 403);
  assert.equal((await db.selectFrom('lesson_progress').select('lesson_id').execute()).length, 0);
}
await test('private video round trip', { timeout: 240000 }, async (t) => {
  const ctx = await fixture(t);
  const id = await upload(ctx);
  const port = process.env.CLAMD_PORT ?? (await scanner(t));
  await job(t, ctx, port);
  await replay(ctx);
  await playback(ctx, id);
});

await test('reject invalid MP4 and avoid upscaling a 480p AAC source', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'media-case-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const task = { cwd, progress: { encodedMs: 0 }, signal: AbortSignal.timeout(30000) };
  await writeFile(join(cwd, 'source.mp4'), 'invalid');
  await assert.rejects(encode(task), /Media process failed/);
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=854x480:rate=24',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-t',
      '2',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-c:a',
      'aac',
      '-y',
      'source.mp4',
    ],
    { cwd },
  );
  const output = await encode(task);
  assert.ok(output.audio);
  assert.deepEqual(
    output.paths.filter((path) => path.endsWith('index.m3u8')),
    ['v360p/index.m3u8', 'v480p/index.m3u8'],
  );
});
