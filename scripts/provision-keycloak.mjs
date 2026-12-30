import { readFile } from 'node:fs/promises';
import { createBrowserFlow } from './local-mfa.mjs';

const file = new URL('../infra/keycloak/elearn-realm.json', import.meta.url);

function localPort(value = '8080') {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535)
    throw new Error('Invalid local Keycloak port.');
  return port;
}

function localUrl(value, path, allowDocker = false) {
  const url = URL.parse(value ?? '');
  const hosts = ['localhost', '127.0.0.1'];
  if (allowDocker) hosts.push('host.docker.internal');
  if (
    !url ||
    !hosts.includes(url.hostname) ||
    url.pathname !== path ||
    url.href !== url.origin + path ||
    !['http:', 'https:'].includes(url.protocol)
  ) {
    throw new Error('Invalid local Keycloak URL.');
  }
  return url;
}

function configuration(env) {
  if (env.NODE_ENV === 'production') throw new Error('The realm initializer is local only.');
  const callback = localUrl(env.AUTH_CALLBACK_URL, '/api/v1/auth/callback');
  const backchannel = localUrl(env.AUTH_BACKCHANNEL_URL, '/api/v1/auth/backchannel-logout', true);
  const web = localUrl(env.AUTH_WEB_ORIGIN, '/');
  if (!env.LOCAL_KEYCLOAK_ADMIN_PASSWORD || (env.AUTH_CLIENT_SECRET?.length ?? 0) < 24) {
    throw new Error('Missing local realm URLs or secrets. See the authentication runbook.');
  }
  return {
    base: 'http://127.0.0.1:' + localPort(env.LOCAL_KEYCLOAK_PORT),
    adminPassword: env.LOCAL_KEYCLOAK_ADMIN_PASSWORD,
    testPassword: env.LOCAL_AUTH_TEST_PASSWORD,
    secret: env.AUTH_CLIENT_SECRET,
    eventSecret: env.AUTH_EVENT_CLIENT_SECRET,
    callback: callback.href,
    backchannel: backchannel.href,
    webOrigin: web.origin,
  };
}

async function adminToken(config) {
  const result = await fetch(config.base + '/realms/master/protocol/openid-connect/token', {
    method: 'POST',
    redirect: 'error',
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: 'elearn_local_admin',
      password: config.adminPassword,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!result.ok) throw new Error('Local Keycloak administrator login failed.');
  const json = await result.json();
  if (typeof json.access_token !== 'string')
    throw new Error('Missing Keycloak administration token.');
  return json.access_token;
}

function administrator(base, token) {
  return (path, method = 'GET', body) =>
    fetch(base + '/admin/realms' + path, {
      method,
      redirect: 'error',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
}

function verifyRecovery(realm) {
  if (
    !realm.resetPasswordAllowed ||
    !realm.eventsEnabled ||
    !realm.enabledEventTypes?.includes('UPDATE_PASSWORD') ||
    (realm.eventsExpiration > 0 && realm.eventsExpiration < 86400) ||
    realm.browserFlow !== 'elearn-browser'
  ) {
    throw new Error(
      'Review existing realm recovery and OTP settings in docs/runbooks/local-recovery.md.',
    );
  }
}

async function verifyExistingRealm(admin, config, realm) {
  verifyRecovery(realm);
  const result = await admin('/elearn/clients?clientId=elearn-bff');
  if (!result.ok) throw new Error('Cannot verify the existing local client.');
  const [client] = await result.json();
  if (
    !client?.redirectUris?.includes(config.callback) ||
    client.attributes?.['backchannel.logout.url'] !== config.backchannel ||
    client.attributes?.['pkce.code.challenge.method'] !== 'S256' ||
    client.publicClient
  ) {
    throw new Error(
      'Existing Keycloak client differs from local settings. Review the realm configuration.',
    );
  }
}

async function ensureRealm(admin, config) {
  if (!config.eventSecret || config.eventSecret.length < 24 || config.secret === config.eventSecret)
    throw new Error('Set a separate AUTH_EVENT_CLIENT_SECRET for the local event reader.');
  const realm = JSON.parse(await readFile(file, 'utf8'));
  const realmState = await admin('/elearn');
  if (realmState.ok) {
    await verifyExistingRealm(admin, config, await realmState.json());
    return;
  }
  if (realmState.status !== 404) throw new Error('Cannot read the local Keycloak realm.');
  const client = realm.clients[0];
  client.secret = config.secret;
  client.redirectUris = [config.callback];
  client.webOrigins = [config.webOrigin];
  client.attributes['backchannel.logout.url'] = config.backchannel;
  const created = await admin('', 'POST', realm);
  if (!created.ok)
    throw new Error('Local Keycloak realm creation failed with HTTP ' + created.status);
  await createBrowserFlow(admin);
}

async function readLocal(admin, path) {
  const response = await admin('/elearn/' + path);
  if (!response.ok) throw new Error('Could not inspect local Keycloak event access.');
  return response.json();
}

async function ensureEvents(admin, secret) {
  const clientId = 'elearn-events';
  const find = () => readLocal(admin, 'clients?clientId=' + clientId);
  let [reader] = await find();
  if (!reader) {
    const created = await admin('/elearn/clients', 'POST', {
      clientId,
      secret,
      protocol: 'openid-connect',
      publicClient: false,
      serviceAccountsEnabled: true,
      directAccessGrantsEnabled: false,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      fullScopeAllowed: false,
    });
    if (!created.ok) throw new Error('Cannot create local event reader.');
    [reader] = await find();
  }
  if (
    !reader?.serviceAccountsEnabled ||
    reader.publicClient ||
    reader.fullScopeAllowed ||
    reader.directAccessGrantsEnabled ||
    reader.standardFlowEnabled ||
    reader.implicitFlowEnabled
  )
    throw new Error('Local event reader differs from the restricted configuration.');
  await grantEvents(admin, reader);
}

async function grantEvents(admin, reader) {
  const scopes = await readLocal(admin, 'client-scopes');
  const scope = scopes.find((item) => item.name === 'kc-admin-api');
  if (!scope) throw new Error('Missing Keycloak admin API audience scope.');
  const mapped = await admin(
    '/elearn/clients/' + reader.id + '/default-client-scopes/' + scope.id,
    'PUT',
  );
  if (!mapped.ok) throw new Error('Cannot configure event reader audience.');
  const [management] = await readLocal(admin, 'clients?clientId=realm-management');
  const role = await readLocal(admin, 'clients/' + management.id + '/roles/view-events');
  const user = await readLocal(admin, 'clients/' + reader.id + '/service-account-user');
  for (const path of [
    'clients/' + reader.id + '/scope-mappings',
    'users/' + user.id + '/role-mappings',
  ]) {
    const mapping = path + '/clients/' + management.id;
    const assigned = await readLocal(admin, mapping);
    if (assigned.some((item) => item.id !== role.id))
      throw new Error('Unexpected event reader permissions.');
    if (assigned.length === 0) {
      const granted = await admin('/elearn/' + mapping, 'POST', [role]);
      if (!granted.ok) throw new Error('Cannot grant read-only access to local events.');
    }
  }
}

async function ensureFixture(admin, password) {
  if (!password) return;
  if (password.length < 12)
    throw new Error('The fixture password must have at least 12 characters.');
  const email = 'local-student@example.invalid';
  const result = await admin('/elearn/users?email=' + encodeURIComponent(email) + '&exact=true');
  if (!result.ok) throw new Error('Cannot look up the local fixture.');
  if ((await result.json()).length) return;
  const created = await admin('/elearn/users', 'POST', {
    username: email,
    firstName: 'Local',
    lastName: 'Student',
    email,
    emailVerified: true,
    enabled: true,
    credentials: [{ type: 'password', value: password, temporary: false }],
  });
  if (!created.ok) throw new Error('Local fixture creation failed with HTTP ' + created.status);
}

export async function localAdmin(env) {
  const config = configuration(env);
  return administrator(config.base, await adminToken(config));
}

export async function provisionLocalRealm(env) {
  const config = configuration(env);
  const admin = administrator(config.base, await adminToken(config));
  await ensureRealm(admin, config);
  await ensureEvents(admin, config.eventSecret);
  await ensureFixture(admin, config.testPassword);
  return admin;
}

if (import.meta.main) {
  try {
    await provisionLocalRealm(process.env);
    process.stdout.write('Local Keycloak realm is ready.\n');
  } catch (error) {
    process.stderr.write(
      (error instanceof Error ? error.message : 'Keycloak setup failed.') + '\n',
    );
    process.exitCode = 1;
  }
}
