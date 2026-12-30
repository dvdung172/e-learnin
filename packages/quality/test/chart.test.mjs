import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parseAllDocuments } from 'yaml';

function render(...flags) {
  const output = execFileSync('helm', ['template', 't9', 'infra/helm/elearn', ...flags], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return parseAllDocuments(output).map((doc) => {
    assert.deepEqual(doc.errors, []);
    return doc.toJS();
  });
}
const manifests = render();
const resources = (kind) => manifests.filter((item) => item.kind === kind);
const scaled = resources('ScaledJob')[0].spec;
const job = scaled.jobTargetRef;
const media = job.template.spec;

await test('four private services have independent probes and a restricted runtime', () => {
  assert.equal(resources('Deployment').length, 4);
  assert.equal(resources('Service').length, 4);
  assert.ok(resources('Service').every((item) => item.spec.type === 'ClusterIP'));
  assert.equal(resources('Secret').length, 0);
  for (const { spec } of resources('Deployment')) {
    const pod = spec.template.spec;
    const [container] = pod.containers;
    assert.equal(pod.automountServiceAccountToken, container.name === 'processing-api');
    assert.equal(container.livenessProbe.httpGet.path, '/health/live');
    assert.equal(container.readinessProbe.httpGet.path, '/health/ready');
    assert.ok(container.startupProbe);
    check(pod, container);
  }
});
function check(pod, container) {
  assert.ok(pod.securityContext.runAsNonRoot && pod.securityContext.runAsUser > 0);
  assert.equal(container.securityContext.readOnlyRootFilesystem, true);
  assert.equal(container.securityContext.allowPrivilegeEscalation, false);
  assert.deepEqual(container.securityContext.capabilities.drop, ['ALL']);
  for (const budget of ['requests', 'limits']) {
    for (const key of ['cpu', 'memory', 'ephemeral-storage'])
      assert.ok(container.resources[budget][key]);
  }
}
await test('only ready messages dispatch isolated single-command Jobs', () => {
  const [trigger] = scaled.triggers;
  assert.equal(trigger.type, 'rabbitmq');
  assert.equal(trigger.metadata.queueName, 'video.transcode.v1');
  assert.equal(trigger.metadata.excludeUnacknowledged, 'true');
  assert.equal(trigger.metadata.protocol, 'http');
  assert.equal(scaled.minReplicaCount, 0);
  assert.equal(scaled.maxReplicaCount, 1);
  assert.equal(scaled.rollout.strategy, 'gradual');
  assert.deepEqual([job.completions, job.parallelism, job.backoffLimit], [1, 1, 0]);
  assert.equal(media.restartPolicy, 'Never');
  assert.equal(media.automountServiceAccountToken, false);
  assert.ok(media.affinity.nodeAffinity.requiredDuringSchedulingIgnoredDuringExecution);
  assert.equal(media.tolerations[0].key, 'elearn.io/media');
  const [worker] = media.containers;
  check(media, worker);
  check(media, media.initContainers[0]);
  const keys = worker.env
    .filter((item) => item.valueFrom)
    .map((item) => item.valueFrom.secretKeyRef);
  assert.equal(keys.length, 5);
  assert.ok(
    keys.every((item) => item.name === 'elearn-consumer' && item.key.startsWith('RABBITMQ_')),
  );
  assert.equal(
    media.volumes.find((volume) => volume.name === 'identity').projected.sources[0]
      .serviceAccountToken.audience,
    'elearn-processing',
  );
});
await test('reject mutable releases, missing capacity and credentials in config', () => {
  for (const value of [
    'environment=production',
    'images.web=elearn/web:latest',
    'media.maxJobs=0',
    'config.api.API_DB_PASSWORD=invalid',
  ]) {
    assert.throws(() => render('--set', value));
  }
});
