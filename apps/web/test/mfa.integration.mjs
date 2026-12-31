import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { startAuthBrowser } from './keycloak.integration.mjs';

const email = 'local-student@example.invalid';
const password = process.env.NEW_AUTH_TEST_PASSWORD;
const periodMs = 30_000;
assert(password);

function authenticatorCode(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / periodMs)));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest.at(-1) & 15;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

async function signIn({ browser, web, issuer }, challenge) {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(web.origin + '/profile');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('#username').waitFor();
  assert(new URL(page.url()).origin === issuer.origin);
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await page.locator(challenge).waitFor();
  assert(new URL(page.url()).origin === issuer.origin);
  const response = await page.request.get(web.origin + '/api/v1/me', { maxRedirects: 0 });
  assert.equal(response.status(), 401);
  return page;
}

async function enroll(app) {
  const page = await signIn(app, '#kc-totp-settings-form');
  const secret = await page.locator('#totpSecret').inputValue();
  assert(secret.length > 0);
  await page.locator('#userLabel').fill('Local authenticator');
  const code = authenticatorCode(secret);
  await page.locator('#totp').fill(code);
  await page.locator('#saveTOTPBtn').click();
  await page.getByText(email).waitFor();
  await page.close();
  if (authenticatorCode(secret) === code) await wait(periodMs - (Date.now() % periodMs) + 500);
  return secret;
}

await test(
  'administrator sign-in rejects invalid OTP and accepts a fresh one',
  { timeout: 90000 },
  async (t) => {
    const app = await startAuthBrowser(t);
    let stage = 'enrollment';
    try {
      const secret = await enroll(app);
      stage = 'second factor required';
      const page = await signIn(app, '#kc-otp-login-form');
      stage = 'invalid second factor';
      await page.locator('#otp').fill('12345');
      await page.locator('#kc-login').click();
      await page.locator('#otp[aria-invalid="true"]').waitFor();
      const profile = app.web.origin + '/api/v1/me';
      const denied = await page.request.get(profile, { maxRedirects: 0 });
      assert.equal(denied.status(), 401);
      stage = 'valid second factor';
      assert(new URL(page.url()).origin === app.issuer.origin);
      await page.locator('#otp').fill(authenticatorCode(secret));
      await page.locator('#kc-login').click();
      await page.getByText(email).waitFor();
      const response = await page.request.get(profile, { maxRedirects: 0 });
      assert.equal(response.status(), 200);
      const user = await response.json();
      assert(user.email === email && user.roles.includes('ADMIN'));
    } catch (error) {
      const line = error.stack?.match(/mfa\.integration\.mjs:(\d+)/)?.[1];
      throw new Error(`MFA failed at ${stage} (${error.name}, line ${line})`);
    }
  },
);
