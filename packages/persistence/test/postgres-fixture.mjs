import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { Pool } from 'pg';

const bootstrap = fileURLToPath(
  new URL('../../../infra/docker/postgres/01-databases.sql', import.meta.url),
);

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 120_000 }).trim();
}

async function waitForDatabase(container) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const probe = spawnSync(
      'docker',
      ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'elearn'],
      { timeout: 3000, stdio: 'ignore' },
    );
    if (probe.status === 0) return;
    await setTimeout(500);
  }
  throw new Error('Disposable PostgreSQL did not become ready.');
}

function launchPostgres(secrets) {
  const name = 'elearn-db-test-' + randomBytes(6).toString('hex');
  return execFileSync(
    'docker',
    [
      'run',
      '--rm',
      '--detach',
      '--name',
      name,
      '--publish',
      '127.0.0.1::5432',
      '--tmpfs',
      '/var/lib/postgresql/data',
      '--mount',
      'type=bind,source=' +
        bootstrap +
        ',target=/docker-entrypoint-initdb.d/01-databases.sql,readonly',
      '--env',
      'POSTGRES_PASSWORD',
      '--env',
      'LOCAL_APP_DB_PASSWORD',
      '--env',
      'LOCAL_KEYCLOAK_DB_PASSWORD',
      '--env',
      'POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256',
      'postgres:17.12-bookworm',
    ],
    { encoding: 'utf8', env: { ...process.env, ...secrets }, timeout: 120_000 },
  ).trim();
}

export async function startPostgres(t) {
  const secrets = {
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    LOCAL_APP_DB_PASSWORD: randomBytes(24).toString('hex'),
    LOCAL_KEYCLOAK_DB_PASSWORD: randomBytes(24).toString('hex'),
  };
  const container = launchPostgres(secrets);
  const pools = [];
  t.after(async () => {
    try {
      await Promise.all(pools.map((pool) => pool.end()));
    } finally {
      docker('stop', container);
    }
  });

  const port = Number(docker('port', container, '5432/tcp').split(':').at(-1));
  const base = {
    host: '127.0.0.1',
    port,
    database: 'elearn',
    connectionTimeoutMillis: 1_000,
    statement_timeout: 10_000,
  };
  const adminConfig = { ...base, user: 'postgres', password: secrets.POSTGRES_PASSWORD };
  const appConfig = { ...base, user: 'elearn_app', password: secrets.LOCAL_APP_DB_PASSWORD };
  const admin = new Pool(adminConfig);
  const app = new Pool(appConfig);
  pools.push(admin, app);
  await waitForDatabase(container);
  return { admin, app, adminConfig, appConfig, container };
}
