import fastify from 'fastify';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Kysely } from 'kysely';
import type { DB } from '@elearn/persistence';
import { claimBody, heartbeat, credentials, finish, prefix, profile } from '@elearn/contracts';
import { claimCommand } from '@elearn/video';
import type { Storage } from '@elearn/video';
import { z } from 'zod';
import { beat, freeze, lookup, commit, fail } from './attempt.ts';
import type { Owner } from './attempt.ts';
import { verify } from './verify.ts';

const base = '/internal/v1/jobs/:jobId';
const path = base + '/attempts/:attemptNo';
const job = z.object({ jobId: z.uuid() });
const params = job.extend({ attemptNo: z.coerce.number().int().positive() });
type Service = { db: Kysely<DB>; store: Storage; owner: Owner };
async function claim({ db, store, owner }: Service, id: string, input: unknown) {
  const body = claimBody.parse(input);
  const row = await db
    .selectFrom('outbox')
    .select('payload')
    .where('command_id', '=', body.commandId)
    .executeTakeFirstOrThrow();
  const message = claimBody.loose().extend({ jobId: z.uuid() }).parse(row.payload);
  if (
    message.jobId !== id ||
    message.generation !== body.generation ||
    message.videoId !== body.videoId ||
    message.profileVersion !== body.profileVersion
  )
    throw new Error('Mismatch');
  const result = await claimCommand(db, row.payload, {
    ...owner,
    deadlineSeconds: profile.deadlineSeconds,
  });
  if (result.decision !== 'ACCEPTED') return result;
  const upload = await db
    .selectFrom('videos as v')
    .innerJoin('upload_sessions as u', 'u.id', 'v.verified_upload_id')
    .select(['u.object_key', 'u.size_bytes', 'u.file_digest'])
    .where('v.id', '=', body.videoId)
    .where('u.state', '=', 'VERIFIED')
    .executeTakeFirstOrThrow();
  return {
    ...result,
    source: {
      url: await store.readGrant(upload.object_key),
      sizeBytes: Number(upload.size_bytes),
      digest: upload.file_digest,
      imageDigest: owner.imageDigest,
    },
  };
}

async function finalize(service: Service, ref: z.infer<typeof params>, input: unknown) {
  const { db, store, owner } = service;
  const { generation, reportDigest } = finish.parse(input);
  const attempt = await lookup(db, { ...ref, generation }, owner);
  const result = { state: 'COMPLETED', ...ref };
  if (attempt.state === 'SUCCEEDED' && attempt.hash === reportDigest) return result;
  if (!attempt.active) throw new Error('Expired');
  if (attempt.state === 'RUNNING') await freeze(db, attempt, owner, reportDigest);
  else if (attempt.state !== 'VERIFYING' || attempt.hash !== reportDigest)
    throw new Error('Report conflict');
  const report = await verify(store, attempt, reportDigest);
  await commit(db, attempt, owner, { report, bucket: store.output, hash: reportDigest });
  const root = 'staging/' + prefix(attempt, attempt.attemptNo);
  const cleanup = await Promise.allSettled(
    [...report.files.map((file) => file.path), 'result.json'].map((name) =>
      store.discard(root + name),
    ),
  );
  return { ...result, cleanupPending: cleanup.some((item) => item.status === 'rejected') };
}

type Runtime = Omit<Service, 'owner'> & {
  authenticate: (token: string) => Promise<Owner>;
  tls?: { cert: Buffer; key: Buffer };
};
function secure(app: FastifyInstance, runtime: Runtime) {
  const { db, store } = runtime;
  const owners = new WeakMap<FastifyRequest, Owner>();
  function service(req: FastifyRequest): Service {
    const owner = owners.get(req);
    if (!owner) throw new Error('Missing identity');
    return { db, store, owner };
  }
  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_req, reply) => {
    const ready = await db
      .selectFrom('roles')
      .select('code')
      .limit(1)
      .executeTakeFirst()
      .catch(() => null);
    return reply.code(ready ? 200 : 503).send({ ready: Boolean(ready) });
  });
  app.addHook('onRequest', async (req, reply) => {
    if (['/health/live', '/health/ready'].includes(req.routeOptions.url ?? '')) return;
    const auth = req.headers.authorization;
    const owner = auth?.startsWith('Bearer ')
      ? await runtime.authenticate(auth.slice(7)).catch(() => null)
      : null;
    if (!owner) return reply.code(403).send({ code: 'WORKLOAD_DENIED' });
    owners.set(req, owner);
  });
  app.setErrorHandler((error, _req, reply) => {
    const status = error instanceof z.ZodError ? 422 : 409;
    void reply.code(status).send({ code: status === 422 ? 'COMMAND_MISMATCH' : 'RECONCILING' });
  });
  return service;
}
export function processingApi(runtime: Runtime): FastifyInstance {
  const { db, store, tls } = runtime;
  const options = {
    logger: false,
    bodyLimit: 8192,
    requestTimeout: 10000,
    ...(tls ? { https: tls } : {}),
  };
  const app = fastify(options);
  const service = secure(app, runtime);
  app.post(base + '/claim', (req) => claim(service(req), job.parse(req.params).jobId, req.body));
  app.put(path + '/heartbeat', (req) => {
    const { owner } = service(req);
    const input = heartbeat.parse(req.body);
    return beat(db, { ...params.parse(req.params), generation: input.generation }, owner, input);
  });
  app.post(path + '/credentials', async (req) => {
    const { owner } = service(req);
    const input = credentials.parse(req.body);
    const attempt = await lookup(
      db,
      { ...params.parse(req.params), generation: input.generation },
      owner,
    );
    if (!attempt.active || attempt.state !== 'RUNNING') throw new Error('Inactive attempt');
    const root = 'staging/' + prefix(attempt, attempt.attemptNo);
    return {
      grants: await Promise.all(
        input.objects.map(async (name) => ({ name, url: await store.writeGrant(root + name) })),
      ),
    };
  });
  app.post(path + '/finish', (req) => finalize(service(req), params.parse(req.params), req.body));
  app.post(path + '/fail', async (req) => {
    const { owner } = service(req);
    const { generation } = z
      .object({ generation: z.int().positive(), errorCode: z.literal('MEDIA_INVALID') })
      .parse(req.body);
    const attempt = await lookup(db, { ...params.parse(req.params), generation }, owner);
    if (!attempt.active) throw new Error('No lease');
    await fail(db, attempt, owner);
    return { state: 'PROCESSING_FAILED' };
  });
  return app;
}
