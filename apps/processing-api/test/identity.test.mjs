import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { workload } from '../dist/identity.js';

const imageDigest = 'sha256:' + 'a'.repeat(64);
const env = {
  POD_NAMESPACE: 'elearn',
  MEDIA_ACCOUNT: 'worker',
  MEDIA_SCALER: 'video',
  MEDIA_IMAGE: 'example/media@' + imageDigest,
};
function fixture(snapshots = []) {
  const podUid = randomUUID();
  const job = { kind: 'Job', name: 'job', uid: randomUUID(), controller: true };
  const scaler = { kind: 'ScaledJob', name: 'video', uid: randomUUID(), controller: true };
  const user = {
    username: 'system:serviceaccount:elearn:worker',
    extra: {
      'authentication.kubernetes.io/pod-name': ['pod'],
      'authentication.kubernetes.io/pod-uid': [podUid],
    },
  };
  const status = { authenticated: true, audiences: ['elearn-processing'], user };
  const pod = {
    metadata: { uid: podUid, ownerReferences: [job] },
    spec: {
      serviceAccountName: 'worker',
      containers: [{ name: 'media-job', image: env.MEDIA_IMAGE }],
    },
    status: {
      phase: 'Running',
      containerStatuses: [{ name: 'media-job', imageID: env.MEDIA_IMAGE }],
    },
  };
  const routes = {
    '/apis/authentication.k8s.io/v1/tokenreviews': { status },
    '/api/v1/namespaces/elearn/pods/pod': pod,
    '/apis/batch/v1/namespaces/elearn/jobs/job': {
      metadata: { uid: job.uid, ownerReferences: [scaler] },
    },
    '/apis/keda.sh/v1alpha1/namespaces/elearn/scaledjobs/video': { metadata: { uid: scaler.uid } },
  };
  const authenticate = workload(env, async (path, body) => {
    if (body) assert.deepEqual(body.spec, { token: 'fixture', audiences: ['elearn-processing'] });
    if (routes[path] === pod && snapshots.length) return { ...pod, status: snapshots.shift() };
    return routes[path];
  });
  return { podUid, status, pod, job, scaler, authenticate };
}
await test('resolve a live Pod through TokenReview and both controllers', async () => {
  const { authenticate, podUid } = fixture();
  assert.deepEqual(await authenticate('fixture'), { podUid, imageDigest });
});
const invalid = {
  revoked: (x) => {
    x.status.authenticated = false;
  },
  audience: (x) => {
    x.status.audiences = ['kubernetes'];
  },
  account: (x) => {
    x.status.user.username = 'system:serviceaccount:other:worker';
  },
  replaced: (x) => {
    x.pod.metadata.uid = randomUUID();
  },
  terminating: (x) => {
    x.pod.metadata.deletionTimestamp = new Date().toISOString();
  },
  image: (x) => {
    x.pod.spec.containers[0].image = 'example/other';
  },
  job: (x) => {
    x.job.uid = randomUUID();
  },
  scaler: (x) => {
    x.scaler.uid = randomUUID();
  },
};
for (const [reason, mutate] of Object.entries(invalid)) {
  await test('reject identity mismatch: ' + reason, async () => {
    const item = fixture();
    mutate(item);
    await assert.rejects(item.authenticate('fixture'));
  });
}

await test('wait for the kubelet to publish the running container digest', async () => {
  const { authenticate, podUid } = fixture([
    { phase: 'Pending' },
    { phase: 'Running', containerStatuses: [{ name: 'media-job', imageID: '' }] },
  ]);
  assert.deepEqual(await authenticate('fixture'), { podUid, imageDigest });
});
await test('never accept a Pod that stays pending', async () => {
  const { authenticate } = fixture(Array(5).fill({ phase: 'Pending' }));
  await assert.rejects(authenticate('fixture'), /Pod not ready/);
});
await test('do not retry a completed Pod as a startup delay', async () => {
  const { authenticate } = fixture([{ phase: 'Succeeded' }]);
  await assert.rejects(authenticate('fixture'));
});
