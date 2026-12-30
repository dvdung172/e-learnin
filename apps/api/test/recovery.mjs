import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { RequireRoles } from '../dist/identity/session-guard.js';
import { digest } from '../dist/identity/auth/secrets.js';

export async function checkMissedReset(server, begin, events, subject) {
  const sessions = [];
  for (let index = 0; index < 2; index++) {
    const token = sessionToken(await server.inject(await begin(true, 'login')));
    const me = () =>
      server.inject({ url: '/api/v1/me', headers: { cookie: 'elearn_session=' + token } });
    assert.equal((await me()).statusCode, 200);
    sessions.push(me);
  }
  const authTime = Math.floor(Date.now() / 1000) - 60;
  const previousLogin = await begin(true, 'login', { authTime });
  const sid = randomUUID();
  const recovery = await begin(true, 'forgot-password', { authTime, sid });
  events.push({ time: Date.now(), type: 'UPDATE_PASSWORD', userId: randomUUID() });
  const wrongSubject = await sessions[0]();
  assert.equal(wrongSubject.statusCode, 503);
  assert.equal(wrongSubject.json().code, 'IDP_UNAVAILABLE');
  events[0] = { time: Date.now(), type: 'UPDATE_PASSWORD', userId: subject, sessionId: sid };
  const stale = await server.inject(previousLogin);
  assert.equal(stale.statusCode, 400);
  assert.equal(stale.json().code, 'INVALID_STATE');
  assert.equal(stale.cookies.length, 0);
  assert.equal((await server.inject(recovery)).statusCode, 303);
  for (const me of sessions) {
    const expired = await me();
    assert.equal(expired.statusCode, 401);
    assert.equal(expired.json().code, 'SESSION_EXPIRED');
    events.length = 0;
  }
}

export async function checkRecovery(
  { server, guard, begin, admin, origin },
  provider,
  results,
  id,
) {
  const recovery = await begin(true, 'forgot-password', { acr: '2' });
  const wrongIssuer = await server.inject({
    ...recovery,
    url: recovery.url + '&iss=https://wrong.invalid',
  });
  assert.equal(wrongIssuer.json().code, 'INVALID_STATE');
  const recovered = await server.inject(recovery);
  assert.equal(recovered.statusCode, 303);
  assert.equal(recovered.headers.location, origin + '/register/complete');
  assert.equal((await server.inject(recovery)).json().code, 'INVALID_STATE');
  const mfa = sessionToken(recovered);
  const basic = sessionToken(results[0]);
  await checkAdminGuard(guard, admin, id, { basic, mfa });
  await checkExpiredLogout(server, admin, sessionToken(results[1]), origin);
  await admin.query("UPDATE elearn.users SET status='LOCKED' WHERE id=$1", [id]);
  for (const action of ['login', 'forgot-password']) {
    const locked = await server.inject(await begin(true, action));
    assert.equal(locked.statusCode, 403);
    assert.equal(locked.json().code, 'ACCOUNT_LOCKED');
    assert.equal(locked.cookies.length, 0);
  }
  const status = await admin.query('SELECT status FROM elearn.users WHERE id=$1', [id]);
  assert.equal(status.rows[0].status, 'LOCKED');
  await admin.query("UPDATE elearn.users SET status='ACTIVE' WHERE id=$1", [id]);
  const { rows } = await admin.query(
    'SELECT oidc_sid FROM elearn.app_sessions WHERE token_hash=$1',
    [digest(basic)],
  );
  await checkBackchannel(server, { ...provider, sid: rows[0].oidc_sid }, basic, mfa);
}

function sessionToken(result) {
  return result.cookies.find((item) => item.name === 'elearn_session').value;
}

async function checkAdminGuard(guard, admin, id, { basic, mfa }) {
  class Resource {}
  RequireRoles('ADMIN')(Resource);
  const access = (token) =>
    guard.canActivate({
      getClass: () => Resource,
      getHandler: () => Resource.prototype.constructor,
      switchToHttp: () => ({ getRequest: () => ({ cookies: { elearn_session: token } }) }),
    });
  await assert.rejects(access(mfa), { code: 'FORBIDDEN' });
  await admin.query("INSERT INTO elearn.user_roles VALUES ($1,'ADMIN')", [id]);
  await assert.rejects(access(basic), { code: 'FORBIDDEN' });
  assert.equal(await access(mfa), true);
  await admin.query("DELETE FROM elearn.user_roles WHERE user_id=$1 AND role_code='ADMIN'", [id]);
  await assert.rejects(access(mfa), { code: 'FORBIDDEN' });
}

async function checkExpiredLogout(server, admin, token, origin) {
  await admin.query(
    'UPDATE elearn.app_sessions SET expires_at=clock_timestamp() WHERE token_hash=$1',
    [digest(token)],
  );
  const result = await server.inject({
    method: 'POST',
    url: '/api/v1/auth/logout',
    headers: { origin, cookie: 'elearn_session=' + token },
  });
  assert.equal(result.statusCode, 204);
  assert.deepEqual(result.cookies.map(({ name }) => name).sort(), [
    'elearn_csrf',
    'elearn_session',
  ]);
  for (const item of result.cookies) {
    assert.equal(item.path, '/');
    assert.equal(item.value, '');
    assert.equal(item.maxAge, 0);
  }
}

async function checkBackchannel(server, { issuer, subject, privateKey, sid }, first, second) {
  const revoke = async (claims) => {
    const logout = await new SignJWT({
      iss: issuer,
      aud: 'elearn-bff',
      jti: randomUUID(),
      events: { 'http://schemas.openid.net/event/backchannel-logout': {} },
      ...claims,
    })
      .setIssuedAt()
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .sign(privateKey);
    return server.inject({
      method: 'POST',
      url: '/api/v1/auth/backchannel-logout',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ logout_token: logout }).toString(),
    });
  };
  const profile = async (token) =>
    (
      await server.inject({
        url: '/api/v1/me',
        headers: { cookie: 'elearn_session=' + token },
      })
    ).statusCode;
  for (const invalid of [
    { iss: 'https://wrong.invalid' },
    { aud: 'other' },
    { events: {} },
    { nonce: randomUUID() },
  ]) {
    const result = await revoke({ sid, ...invalid });
    assert.equal(result.statusCode, 400);
    assert.equal(result.json().code, 'INVALID_LOGOUT_TOKEN');
  }
  assert.equal(await profile(first), 200);
  const jti = randomUUID();
  assert.equal((await revoke({ sid, jti })).statusCode, 200);
  assert.equal(await profile(first), 401);
  assert.equal((await revoke({ sub: subject, jti })).statusCode, 200);
  assert.equal(await profile(second), 200);
  assert.equal((await revoke({ sub: subject })).statusCode, 200);
  assert.equal(await profile(second), 401);
}
