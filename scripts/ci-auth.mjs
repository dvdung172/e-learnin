import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { verifyLockedRecovery, verifyMfa } from './ci-auth-accounts.mjs';
import { provisionLocalRealm } from './provision-keycloak.mjs';

const loopback = '127.0.0.1';
const linux = process.platform === 'linux';
const project = 'elearn-auth-' + randomUUID();

function secret() {
  return randomBytes(32).toString('hex');
}

async function reservePorts() {
  const listeners = [];
  try {
    for (let index = 0; index < 7; index++) {
      const server = createServer().listen(0, loopback);
      listeners.push(server);
      await once(server, 'listening');
    }
    return listeners.map((server) => String(server.address().port));
  } finally {
    for (const server of listeners) server.close();
  }
}

function linuxOverride(databasePort, issuerPort, managementPort, smtpPort) {
  return `services:
  mailpit:
    ports:
      - '127.0.0.1:${smtpPort}:1025'
  keycloak:
    networks: !reset []
    ports: !reset []
    network_mode: host
    environment:
      KC_DB_URL: jdbc:postgresql://127.0.0.1:${databasePort}/keycloak
      KC_HTTP_HOST: 127.0.0.1
      KC_HTTP_PORT: "${issuerPort}"
      KC_HTTP_MANAGEMENT_HOST: 127.0.0.1
      KC_HTTP_MANAGEMENT_PORT: "${managementPort}"
    healthcheck:
      test:
        - CMD
        - bash
        - -ec
        - |
          exec 3<>/dev/tcp/127.0.0.1/${managementPort}
          printf 'GET /health/ready HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3
          read -r status <&3
          [[ "$$status" == 'HTTP/1.1 200 '* ]]
`;
}

function run(command, args, env, input) {
  const result = spawnSync(command, args, {
    env,
    input,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' ' + args.join(' ') + ' failed');
}

async function configuration() {
  const [postgres, keycloak, api, web, management, http, smtp] = await reservePorts();
  const origin = 'http://127.0.0.1:' + web;
  const issuer = 'http://127.0.0.1:' + keycloak + '/realms/elearn';
  const host = linux ? loopback : 'host.docker.internal';
  const system = { HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: process.env.TMPDIR };
  const database = {
    LOCAL_POSTGRES_PORT: postgres,
    LOCAL_APP_DB_PASSWORD: secret(),
    LOCAL_POSTGRES_ADMIN_PASSWORD: secret(),
  };
  const realm = {
    LOCAL_KEYCLOAK_PORT: keycloak,
    LOCAL_KEYCLOAK_ADMIN_PASSWORD: secret(),
    LOCAL_AUTH_TEST_PASSWORD: secret(),
    AUTH_CLIENT_SECRET: secret(),
    AUTH_EVENT_CLIENT_SECRET: secret(),
    AUTH_WEB_ORIGIN: origin,
    AUTH_CALLBACK_URL: 'http://127.0.0.1:' + api + '/api/v1/auth/callback',
    AUTH_BACKCHANNEL_URL: 'http://' + host + ':' + api + '/api/v1/auth/backchannel-logout',
  };
  const env = {
    ...system,
    ...realm,
    LOCAL_POSTGRES_PORT: postgres,
    LOCAL_APP_DB_PASSWORD: database.LOCAL_APP_DB_PASSWORD,
    NODE_ENV: 'development',
    API_PORT: api,
    API_LOG_LEVEL: 'silent',
    API_CORS_ORIGINS: origin,
    AUTH_ENABLED: 'true',
    AUTH_LOCAL_HTTP: 'true',
    AUTH_ISSUER: issuer,
    MAILPIT_ORIGIN: 'http://127.0.0.1:' + http,
    NEW_AUTH_TEST_PASSWORD: secret(),
    REGISTRATION_EMAIL: randomUUID() + '@example.invalid',
    AUTH_SEALING_KEY: secret(),
    WEB_UPLOAD_ORIGIN: '',
  };
  return { system, database, realm, env, ports: { management, http, smtp } };
}

async function verifySmtp(admin, ports) {
  const recipient = 'smtp-test@example.invalid';
  const users = await admin('/master/users?username=elearn_local_admin&exact=true');
  assert.equal(users.status, 200);
  const [user] = await users.json();
  const updated = await admin('/master/users/' + user.id, 'PUT', { email: recipient });
  assert.equal(updated.status, 204);

  const smtpServer = {
    host: linux ? loopback : 'mailpit',
    port: linux ? ports.smtp : '1025',
    from: 'keycloak@example.invalid',
  };
  const configured = await admin('/elearn', 'PUT', {
    smtpServer,
    actionTokenGeneratedByUserLifespan: 15,
  });
  assert.equal(configured.status, 204);
  const sent = await admin('/elearn/testSMTPConnection', 'POST', smtpServer);
  assert.equal(sent.status, 204, 'Keycloak SMTP test failed');
  const response = await fetch('http://127.0.0.1:' + ports.http + '/api/v1/messages', {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  const { messages } = await response.json();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].From.Address, smtpServer.from);
  assert.equal(messages[0].To[0].Address, recipient);
  process.stdout.write('Mailpit received the Keycloak SMTP test message.\n');
}

async function prepareRecovery(admin) {
  const result = await admin('/elearn/clients?clientId=elearn-bff');
  assert.equal(result.status, 200);
  const [client] = await result.json();
  const disabled = await admin('/elearn/clients/' + client.id, 'PUT', {
    attributes: {
      ...client.attributes,
      'backchannel.logout.url': 'http://127.0.0.1:1/unavailable',
    },
  });
  assert.equal(disabled.status, 204);
}

async function verify() {
  const { system, database, realm, env, ports } = await configuration();
  run('pnpm', ['build'], { ...system, AUTH_ISSUER: env.AUTH_ISSUER, WEB_UPLOAD_ORIGIN: '' });
  const compose = composeRunner(system, database, realm, ports);
  try {
    compose('up', '-d', '--wait', '--wait-timeout', '240', 'postgres', 'keycloak', 'mailpit');
    run(process.execPath, ['packages/persistence/src/cli.ts', 'migrate'], {
      ...system,
      ...database,
    });
    const admin = await provisionLocalRealm(realm);
    await verifySmtp(admin, ports);
    for (const file of [
      'tests/ci-auth-http.test.mjs',
      'apps/api/test/keycloak.integration.mjs',
      'apps/web/test/keycloak.integration.mjs',
      'apps/web/test/registration.integration.mjs',
    ]) {
      run(process.execPath, ['--test', file], env);
    }
    const refreshed = await provisionLocalRealm(realm);
    const result = await refreshed(
      '/elearn/users?email=' + encodeURIComponent(env.REGISTRATION_EMAIL) + '&exact=true',
    );
    assert.equal(result.status, 200);
    const accounts = await result.json();
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].emailVerified, true);
    run(process.execPath, ['--test', 'tests/registration-db.test.mjs'], {
      ...env,
      REGISTRATION_SUBJECT: accounts[0].id,
    });
    await prepareRecovery(refreshed);
    await verifyLockedRecovery(env, accounts[0].id, () =>
      run(process.execPath, ['--test', 'apps/web/test/recovery.integration.mjs'], env),
    );
    await verifyMfa(env, realm, () =>
      run(process.execPath, ['--test', 'apps/web/test/mfa.integration.mjs'], env),
    );
  } finally {
    compose('down', '--volumes');
  }
}

function composeRunner(system, database, realm, ports) {
  const env = {
    ...system,
    ...database,
    LOCAL_MAILPIT_HTTP_PORT: ports.http,
    LOCAL_KEYCLOAK_PORT: realm.LOCAL_KEYCLOAK_PORT,
    LOCAL_KEYCLOAK_ADMIN_PASSWORD: realm.LOCAL_KEYCLOAK_ADMIN_PASSWORD,
    LOCAL_KEYCLOAK_DB_PASSWORD: secret(),
    LOCAL_RABBITMQ_PASSWORD: secret(),
  };
  const args = [
    'compose',
    '-p',
    project,
    '--env-file',
    '/dev/null',
    '-f',
    'compose.yaml',
    '-f',
    'compose.mailpit.yaml',
  ];
  if (linux) args.push('-f', '-');
  const input = linux
    ? linuxOverride(
        database.LOCAL_POSTGRES_PORT,
        realm.LOCAL_KEYCLOAK_PORT,
        ports.management,
        ports.smtp,
      )
    : undefined;
  return (...action) => run('docker', [...args, ...action], env, input);
}

await verify();
