import { setTimeout as wait } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Owner } from './attempt.ts';

const audience = 'elearn-processing';
const name = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/);
const parent = z.object({
  kind: z.string(),
  name,
  uid: z.uuid(),
  controller: z.boolean().optional(),
});
const meta = z.object({
  uid: z.uuid(),
  deletionTimestamp: z.null().optional(),
  ownerReferences: z.array(parent),
});
const pod = z.object({
  metadata: meta,
  spec: z.object({
    serviceAccountName: name,
    containers: z.array(z.object({ name, image: z.string() })),
  }),
  status: z.object({
    phase: z.enum(['Pending', 'Running']),
    containerStatuses: z.array(z.object({ name, imageID: z.string().optional() })).default([]),
  }),
});
const review = z.object({
  status: z.object({
    authenticated: z.literal(true),
    audiences: z.array(z.string()).refine((values) => values.includes(audience)),
    user: z.object({
      username: z.string(),
      extra: z.object({
        'authentication.kubernetes.io/pod-name': z.tuple([name]),
        'authentication.kubernetes.io/pod-uid': z.tuple([z.uuid()]),
      }),
    }),
  }),
});
const runtime = z.object({
  POD_NAMESPACE: name,
  MEDIA_ACCOUNT: name,
  MEDIA_SCALER: name,
  MEDIA_IMAGE: z.string().min(1),
});
type Call = (path: string, body?: unknown) => Promise<unknown>;
async function api(path: string, body?: unknown): Promise<unknown> {
  const token = await readFile('/var/run/secrets/kubernetes.io/serviceaccount/token', 'utf8');
  const response = await fetch('https://kubernetes.default.svc' + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(2000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Identity lookup failed');
  return response.json();
}

function controller(metadata: z.infer<typeof meta>, kind: string) {
  const ref = metadata.ownerReferences.find((item) => item.controller && item.kind === kind);
  if (!ref) throw new Error('Unexpected controller');
  return ref;
}

async function verifyJob(call: Call, scope: string, scaler: string, current: z.infer<typeof pod>) {
  const ref = controller(current.metadata, 'Job');
  const job = z
    .object({ metadata: meta })
    .parse(await call('/apis/batch/v1' + scope + '/jobs/' + ref.name));
  const parentRef = controller(job.metadata, 'ScaledJob');
  if (job.metadata.uid !== ref.uid || parentRef.name !== scaler) throw new Error('Unexpected Job');
  const active = z
    .object({ metadata: z.object({ uid: z.uuid(), deletionTimestamp: z.null().optional() }) })
    .parse(await call('/apis/keda.sh/v1alpha1' + scope + '/scaledjobs/' + scaler));
  if (active.metadata.uid !== parentRef.uid) throw new Error('Stale ScaledJob');
}
async function runningPod(
  call: Call,
  path: string,
  expected: { podUid: string; account: string; image: string },
) {
  for (const delay of [0, 150, 350, 750]) {
    if (delay) await wait(delay);
    const current = pod.parse(await call(path));
    const worker = current.spec.containers.find((c) => c.name === 'media-job');
    if (
      current.metadata.uid !== expected.podUid ||
      current.spec.serviceAccountName !== expected.account ||
      worker?.image !== expected.image
    )
      throw new Error('Unexpected Pod');
    const id = current.status.containerStatuses.find((c) => c.name === 'media-job')?.imageID;
    if (current.status.phase === 'Running' && id) {
      const imageDigest = z
        .string()
        .regex(/^sha256:[a-f0-9]{64}$/)
        .parse(id.split('@').at(-1));
      return { current, imageDigest };
    }
  }
  throw new Error('Pod not ready');
}
export function workload(
  env: NodeJS.ProcessEnv,
  call: Call = api,
): (token: string) => Promise<Owner> {
  const {
    POD_NAMESPACE: ns,
    MEDIA_ACCOUNT: account,
    MEDIA_SCALER: scaler,
    MEDIA_IMAGE: image,
  } = runtime.parse(env);
  const scope = '/namespaces/' + ns;
  return async (token) => {
    const result = await call('/apis/authentication.k8s.io/v1/tokenreviews', {
      kind: 'TokenReview',
      apiVersion: 'authentication.k8s.io/v1',
      spec: { token, audiences: [audience] },
    });
    const { user } = review.parse(result).status;
    if (user.username !== 'system:serviceaccount:' + ns + ':' + account)
      throw new Error('Unexpected account');
    const [podName] = user.extra['authentication.kubernetes.io/pod-name'];
    const [podUid] = user.extra['authentication.kubernetes.io/pod-uid'];
    const { current, imageDigest } = await runningPod(
      call,
      '/api/v1' + scope + '/pods/' + podName,
      { podUid, account, image },
    );
    await verifyJob(call, scope, scaler, current);
    return { podUid, imageDigest };
  };
}
