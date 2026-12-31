import { createHash } from 'node:crypto';
import { mkdtemp, open, readFile, rm, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { profile, mediaReport, sourceGrant } from '@elearn/contracts';
import type { Command, Report } from '@elearn/contracts';
import { Broker, eventLogger } from '@elearn/messaging';
import { consumeOne } from './index.ts';
import { encode } from './encode.ts';
import type { Progress } from './encode.ts';
import { scan } from './scan.ts';

const log = eventLogger('media-job');
const config = z
  .object({
    PROCESSING_ORIGIN: z.url(),
    POD_CREDENTIAL: z.string().min(32).optional(),
    CLAMD_PORT: z.coerce.number().int().positive().max(65535),
  })
  .safeParse(process.env);
if (!config.success) throw new Error('Invalid media runtime');
const settings = config.data;
const endpoint = new URL(settings.PROCESSING_ORIGIN);
const local = process.env['NODE_ENV'] === 'test' && endpoint.hostname === '127.0.0.1';
if (endpoint.origin !== settings.PROCESSING_ORIGIN || (!local && endpoint.protocol !== 'https:'))
  throw new Error('Invalid Processing API origin');
async function credential() {
  if (local) return z.string().min(32).parse(settings.POD_CREDENTIAL);
  return readFile('/var/run/elearn/token', 'utf8');
}
const controller = new AbortController();
const signal = controller.signal;
process.once('SIGTERM', () => controller.abort());
process.once('SIGINT', () => controller.abort());

function hash(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
async function call(path: string, body: unknown, abort = signal): Promise<unknown> {
  const response = await fetch(endpoint.origin + '/internal/v1/jobs/' + path, {
    method: path.endsWith('/heartbeat') ? 'PUT' : 'POST',
    headers: {
      Authorization: 'Bearer ' + (await credential()),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.any([abort, AbortSignal.timeout(path.endsWith('/finish') ? 90000 : 10000)]),
  });
  if (!response.ok) throw new Error('Processing request failed');
  return response.json();
}

type Grant = z.infer<typeof sourceGrant>;
type Run = {
  command: Command;
  source: Grant;
  path: string;
  attemptNo: number;
  cwd: string;
  progress: Progress;
};
async function download({ source, cwd, progress }: Run) {
  const space = await statfs(cwd);
  if (space.bavail * space.bsize < profile.maxBytes * 5) throw new Error('Disk budget exceeded');
  const response = await fetch(source.url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get('content-length')) !== source.sizeBytes
  )
    throw new Error('Source unavailable');
  const file = await open(join(cwd, 'source.mp4'), 'wx', 0o600);
  const digest = createHash('sha256');
  try {
    for await (const chunk of response.body) {
      if (!(chunk instanceof Uint8Array)) throw new Error('Invalid source data');
      progress.processedBytes += chunk.length;
      if (progress.processedBytes > source.sizeBytes) throw new Error('Oversized source');
      digest.update(chunk);
      await file.writeFile(chunk);
    }
  } finally {
    await file.close();
  }
  if (progress.processedBytes !== source.sizeBytes || digest.digest('hex') !== source.digest)
    throw new Error('Source changed');
}

async function put(url: string, data: Buffer) {
  const response = await fetch(url, {
    method: 'PUT',
    body: new Uint8Array(data),
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error('Output rejected');
  await response.body?.cancel();
}

async function upload(run: Run, media: Awaited<ReturnType<typeof encode>>) {
  const { command, path, source, attemptNo, cwd, progress } = run;
  const { paths, ...metadata } = media;
  const result = await call(path + '/credentials', {
    generation: command.generation,
    operation: 'WRITE_OUTPUT',
    objects: [...paths, 'result.json'],
  });
  const { grants } = z
    .object({ grants: z.array(z.object({ name: z.string(), url: z.url() })) })
    .parse(result);
  const files: Report['files'] = [];
  for (const name of paths) {
    const data = await readFile(join(cwd, name));
    const url = grants.find((entry) => entry.name === name)?.url;
    if (!url) throw new Error('Missing grant');
    await put(url, data);
    progress.processedBytes += data.length;
    files.push({ path: name, size: data.length, digest: hash(data) });
  }
  const report = mediaReport.parse({
    ...metadata,
    version: 1,
    sourceDigest: source.digest,
    imageDigest: source.imageDigest,
    files,
    attemptNo,
    videoId: command.videoId,
    profileVersion: command.profileVersion,
    jobId: command.jobId,
    generation: command.generation,
  });
  const bytes = Buffer.from(JSON.stringify(report));
  const url = grants.find((entry) => entry.name === 'result.json')?.url;
  if (!url) throw new Error('Missing report grant');
  await put(url, bytes);
  return hash(bytes);
}

function supervise(run: Run) {
  let sequence = 0;
  let pending: Promise<void> | undefined;
  const pulse = async () => {
    const data = await call(run.path + '/heartbeat', {
      ...run.progress,
      generation: run.command.generation,
      seq: ++sequence,
    });
    const lease = z.object({ stop: z.literal(false), leaseUntil: z.iso.datetime() }).parse(data);
    if (Date.parse(lease.leaseUntil) - Date.now() <= 15000) throw new Error('Lease unsafe');
  };
  const timer = setInterval(() => {
    if (!pending)
      pending = pulse()
        .catch(() => controller.abort())
        .finally(() => {
          pending = undefined;
        });
  }, profile.heartbeatMs);
  return {
    pulse,
    stop: async () => {
      clearInterval(timer);
      await pending;
    },
  };
}

async function processVideo(run: Run) {
  const { progress, command, path, cwd } = run;
  const monitor = supervise(run);
  try {
    await monitor.pulse();
    await download(run);
    progress.phase = 'SCAN';
    await scan(join(cwd, 'source.mp4'), settings.CLAMD_PORT, signal);
    const media = await encode({
      cwd,
      progress,
      signal,
      onEncoding: () => log.info({ event: 'video.encoding', correlationId: command.correlationId }),
    });
    progress.phase = 'UPLOAD';
    await monitor.pulse();
    const reportDigest = await upload(run, media);
    progress.phase = 'VERIFY';
    const finished = await call(path + '/finish', { generation: command.generation, reportDigest });
    z.object({ state: z.literal('COMPLETED') }).parse(finished);
    log.info({
      event: 'video.completed',
      correlationId: command.correlationId,
      videoId: command.videoId,
      attemptNo: run.attemptNo,
      encodeMs: media.encodeMs,
    });
  } catch {
    log.error({
      event: 'video.failed',
      phase: progress.phase,
      correlationId: command.correlationId,
    });
    if (!signal.aborted && ['PROBE', 'ENCODE'].includes(progress.phase))
      await call(path + '/fail', {
        generation: command.generation,
        errorCode: 'MEDIA_INVALID',
        phase: progress.phase,
      });
    process.exitCode = 1;
  } finally {
    await monitor.stop();
    await rm(cwd, { recursive: true, force: true });
  }
}

async function main() {
  const broker = new Broker(process.env, log);
  let source: Grant | undefined;
  const result = await consumeOne(
    broker,
    async (command, abort) => {
      const { jobId, commandId, videoId, generation, profileVersion } = command;
      const response = await call(
        jobId + '/claim',
        { commandId, videoId, generation, profileVersion },
        abort,
      );
      if (z.object({ decision: z.literal('ACCEPTED') }).safeParse(response).success)
        source = z.object({ source: sourceGrant }).parse(response).source;
      return response;
    },
    10000,
  ).finally(() => broker.close());
  if (typeof result === 'string') {
    if (result === 'UNRESOLVED') process.exitCode = 1;
    return;
  }
  if (result.claim.decision !== 'ACCEPTED' || !source) return;
  const { attemptNo } = result.claim;
  const path = result.command.jobId + '/attempts/' + attemptNo;
  const cwd = await mkdtemp(join(tmpdir(), 'elearn-media-'));
  await processVideo({
    command: result.command,
    attemptNo,
    path,
    source,
    cwd,
    progress: { phase: 'DOWNLOAD', processedBytes: 0, encodedMs: 0 },
  });
}
await main().catch(() => {
  log.error({ event: 'job.failed' });
  process.exitCode = 1;
});
