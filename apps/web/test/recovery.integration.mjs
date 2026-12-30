import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { startAuthBrowser } from './keycloak.integration.mjs';
import { verificationMail } from './registration.integration.mjs';

const resendCooldownMs = 30000;
const email = 'local-student@example.invalid';
const oldPassword = process.env.LOCAL_AUTH_TEST_PASSWORD;
const newPassword = process.env.NEW_AUTH_TEST_PASSWORD;
assert(newPassword && newPassword !== oldPassword);

async function profileStatus(page, web) {
  const response = await page.request.get(web.origin + '/api/v1/me', { maxRedirects: 0 });
  return response.status();
}

async function openLogin(page, { web, issuer }) {
  await page.goto(web.origin + '/profile');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('#password').waitFor();
  assert(new URL(page.url()).origin === issuer.origin);
}

async function login(app, password, account = email) {
  const page = await app.browser.newPage();
  await openLogin(page, app);
  await page.locator('#username').fill(account);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  return page;
}

async function studentSession(app, password) {
  const page = await login(app, password);
  await page.getByText(email).waitFor();
  assert.equal(await profileStatus(page, app.web), 200);
  return page;
}

async function requestReset(page, { web, issuer }, account) {
  await page.goto(web.origin + '/login');
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).click();
  await page.getByRole('button', { name: 'Tiếp tục với Keycloak' }).click();
  await page.getByRole('link', { name: /forgot password/i }).click();
  const form = page.locator('#kc-reset-password-form');
  await form.waitFor();
  assert(new URL(page.url()).origin === issuer.origin);
  await form.locator('#username').fill(account);
  await form.locator('[type="submit"]').click();
  const feedback = await page
    .getByText(/receive an email/i)
    .first()
    .innerText();
  assert(!feedback.includes(account));
  assert.equal(await profileStatus(page, web), 401);
  return feedback;
}

async function changePassword(page, app, { sessions = [], previousId, account = email }) {
  const { link } = await verificationMail(app.issuer, previousId, account, true);
  await page.goto(link);
  await page.locator('#password-new').waitFor();
  assert(new URL(page.url()).origin === app.issuer.origin);
  await page.locator('#password-new').fill(newPassword);
  await page.locator('#password-confirm').fill(newPassword);
  for (const session of sessions) assert.equal(await profileStatus(session, app.web), 200);
  await page.locator('#kc-passwd-update-form [type="submit"]').click();
  await page.locator('#password-new').waitFor({ state: 'detached' });
  return link;
}

async function checkLockedAccount(app) {
  const account = process.env.REGISTRATION_EMAIL;
  const page = await app.browser.newPage();
  await requestReset(page, app, account);
  await changePassword(page, app, { account });
  const denied = await login(app, newPassword, account);
  await denied.getByText(/ACCOUNT_LOCKED/).waitFor();
  assert.equal(await profileStatus(denied, app.web), 401);
}

async function checkRejectedReset({ browser, web }, link, reason) {
  const page = await browser.newPage();
  await page.goto(link);
  await page.getByText(reason).first().waitFor();
  assert.equal(await page.locator('#password-new').count(), 0);
  assert.equal(await profileStatus(page, web), 401);
}

await test(
  'password reset revokes both sessions even without backchannel delivery',
  { timeout: 110000 },
  async (t) => {
    const app = await startAuthBrowser(t);
    let stage = 'initial sessions';
    try {
      const sessions = [
        await studentSession(app, oldPassword),
        await studentSession(app, oldPassword),
      ];
      stage = 'unknown account';
      const unknown = await app.browser.newPage();
      const feedback = await requestReset(unknown, app, 'missing-student@example.invalid');
      stage = 'expired reset link';
      const expired = await app.browser.newPage();
      assert((await requestReset(expired, app, email)) === feedback);
      const first = await verificationMail(app.issuer, undefined, email);
      await wait(resendCooldownMs + 1000);
      await checkRejectedReset(app, first.link, /expired/i);
      stage = 'known account';
      const page = await app.browser.newPage();
      assert((await requestReset(page, app, email)) === feedback);
      stage = 'password update';
      const link = await changePassword(page, app, { sessions, previousId: first.id });
      stage = 'old BFF sessions';
      for (const session of sessions) assert.equal(await profileStatus(session, app.web), 401);
      stage = 'old SSO sessions';
      for (const session of sessions) await openLogin(session, app);
      stage = 'replayed reset link';
      await checkRejectedReset(app, link, /already been used|invalid action|action expired/i);
      stage = 'old password';
      const rejected = await login(app, oldPassword);
      await rejected
        .getByText(/invalid (username|email).*password/i)
        .first()
        .waitFor();
      assert.equal(await profileStatus(rejected, app.web), 401);
      stage = 'new password';
      await studentSession(app, newPassword);
      stage = 'locked account';
      await checkLockedAccount(app);
    } catch (error) {
      const line = error.stack?.match(/recovery\.integration\.mjs:(\d+)/)?.[1];
      throw new Error(`Recovery failed at ${stage} (${error.name}, line ${line})`);
    }
  },
);
