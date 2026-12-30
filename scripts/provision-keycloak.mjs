import { readFile } from 'node:fs/promises';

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

async function ensureRealm(admin, config) {
  const realm = JSON.parse(await readFile(file, 'utf8'));
  const realmState = await admin('/elearn');
  if (realmState.ok) {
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

export async function provisionLocalRealm(env) {
  const config = configuration(env);
  const admin = administrator(config.base, await adminToken(config));
  await ensureRealm(admin, config);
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
