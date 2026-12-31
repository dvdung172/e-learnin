import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { createDatabase } from '../../packages/persistence/dist/index.js';
import { startPostgres } from '../../packages/persistence/test/postgres-fixture.mjs';
import { migrateDatabase } from '../../packages/persistence/src/migrations.ts';
import { recordVerifiedSource } from '../../packages/video/dist/index.js';
import { source } from '../integration/source.mjs';
import { kubectl, provision, run, cleanup } from './local.mjs';

async function cancel(db) {
  const event = await source(db);
  await recordVerifiedSource(db, event);
  await db
    .updateTable('videos')
    .set({ state: 'CANCELLED' })
    .where('id', '=', event.videoId)
    .execute();
  return event.correlationId;
}
function media() {
  return JSON.parse(kubectl('get', 'pods', '-l', 'app.kubernetes.io/name=media-job', '-o', 'json'))
    .items;
}
function sampleScanner(t, pod) {
  try {
    const sample = kubectl(
      'exec',
      pod.metadata.name,
      '-c',
      'scanner',
      '--',
      'cat',
      '/sys/fs/cgroup/memory.current',
      '/sys/fs/cgroup/cpu.stat',
    );
    t.diagnostic('Scanner ' + sample.split('\n').slice(0, 2).join(' '));
  } catch (error) {
    const current = media().find((item) => item.metadata.uid === pod.metadata.uid);
    if (!current || current.status.phase === 'Pending') throw error;
    t.diagnostic('Pod left Pending during scanner measurement');
  }
}
function failJob(pod) {
  const logs = kubectl('logs', pod.metadata.name, '-c', 'media-job');
  const events = [...logs.matchAll(/"event":"([a-z._]+)"/g)].map((match) => match[1]);
  const exit = pod.status.containerStatuses?.[0]?.state?.terminated ?? {
    reason: pod.status.reason ?? 'Unknown',
    exitCode: 'unavailable',
  };
  throw new Error('Job failed ' + exit.reason + ' ' + exit.exitCode + ' ' + events.join(','));
}
async function completion(t) {
  let previous = '';
  for (let i = 0; i < 100; i++) {
    const pods = media();
    assert.ok(pods.length <= 1, 'Expected at most one media Pod for a single cancellation');
    const [pod] = pods;
    if (pod) {
      const phase = pod.status.phase;
      if (previous !== phase) {
        t.diagnostic(phase);
        previous = phase;
      }
      if (phase === 'Pending' && pod.status.initContainerStatuses?.[0]?.state.running) {
        sampleScanner(t, pod);
      }
      if (phase === 'Failed') failJob(pod);
      if (phase === 'Succeeded') return pod;
    }
    await wait(3000);
  }
  throw new Error('No successful Job');
}
async function database(t) {
  let admin, db;
  t.after(async () => {
    await db?.destroy();
    await admin?.destroy();
  });
  const postgres = await startPostgres(t);
  admin = createDatabase(postgres.adminConfig, assert.fail);
  db = createDatabase(postgres.appConfig, assert.fail);
  await migrateDatabase(admin);
  return { postgres, db };
}
await test(
  'KEDA dispatches a cancelled command to a verified media Pod',
  { timeout: 600000 },
  async (t) => {
    assert.equal(kubectl('config', 'current-context'), 'k3d-elearn-t9');
    const { postgres, db } = await database(t);
    let installed = false;
    t.after(() => {
      if (installed)
        run('helm', [
          'uninstall',
          't9',
          '--kube-context',
          'k3d-elearn-t9',
          '-n',
          'elearn',
          '--wait',
        ]);
      cleanup();
    });
    const host = await provision(t, postgres);
    t.diagnostic('Local dependencies ready');
    assert.equal(media().length, 0);
    const correlation = await cancel(db);
    install(host);
    installed = true;
    kubectl('wait', '--for=condition=Available', 'deployment', '--all', '--timeout=150s');
    t.diagnostic('Deployments ready');
    const pod = await completion(t);
    assert.equal(pod.spec.nodeName, 'k3d-elearn-t9-agent-0');
    const logs = kubectl('logs', pod.metadata.name, '-c', 'media-job')
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.ok(
      logs.some(
        (row) =>
          row.correlationId === correlation &&
          row.event === 'delivery.ack' &&
          row.decision === 'CANCELLED',
      ),
    );
    assert.equal(
      (await db.selectFrom('video_processing_attempts').select('job_id').execute()).length,
      0,
    );
  },
);

function install(host) {
  run('helm', [
    'install',
    't9',
    'infra/helm/elearn',
    '--kube-context',
    'k3d-elearn-t9',
    '-n',
    'elearn',
    '--set-string',
    'media.brokerCIDR=' + host + '/32',
  ]);
}
