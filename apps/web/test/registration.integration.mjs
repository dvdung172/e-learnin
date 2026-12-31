import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { startAuthBrowser } from './keycloak.integration.mjs';

const mailpit = process.env.MAILPIT_ORIGIN;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(mailpit));
const email = process.env.REGISTRATION_EMAIL;
assert(/^[a-z0-9-]+@example\.invalid$/.test(email));
const resendCooldownMs = 30_000;
const password = process.env.LOCAL_AUTH_TEST_PASSWORD;

async function newPage(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  return page;
}

async function readMailbox(path) {
  const response = await fetch(mailpit + '/api/v1/' + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(response.status, 200);
  return response.json();
}

export async function verificationMail(issuer, previousId, recipient = email, reset = false) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const { messages } = await readMailbox('messages');
    const message = messages.find(
      (item) =>
        item.ID !== previousId &&
        item.To[0].Address === recipient &&
        (!reset || /reset/i.test(item.Subject)),
    );
    if (message) {
      const { Text } = await readMailbox('message/' + encodeURIComponent(message.ID));
      const link = URL.parse(Text.match(/https?:\/\/\S+/)?.[0]);
      assert(link && link.origin === issuer.origin && !link.username && !link.password);
      assert(link.pathname === issuer.pathname + '/login-actions/action-token');
      assert(link.searchParams.get('key'));
      return { id: message.ID, link: link.href };
    }
    await wait(100);
  }
  throw new Error('Verification message did not arrive');
}

async function startRegistration(page, web, issuer) {
  await page.goto(web.origin);
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục đăng ký' }).click();
  await page.locator('#email').waitFor();
  assert(new URL(page.url()).origin === issuer.origin);
  await page.locator('#firstName').fill('Test');
  await page.locator('#lastName').fill('Student');
  await page.locator('#email').fill(email);
}

async function submit(page, confirmation) {
  await page.locator('#password-new').fill(password);
  await page.locator('#password-confirm').fill(confirmation);
  await page.locator('form#kc-passwd-update-form [type="submit"]').click();
}

async function assertAnonymous(page, web) {
  const response = await page.request.get(web.origin + '/api/v1/me', { maxRedirects: 0 });
  assert.equal(response.status(), 401);
}

async function checkRejectedLink(browser, web, link, reason) {
  const page = await newPage(browser);
  await page.goto(link);
  await page.getByText(reason).first().waitFor();
  await assertAnonymous(page, web);
  await page.close();
}

async function verifyStudent(page, web, link) {
  await page.goto(link);
  await submit(page, password + 'x');
  await page
    .getByText(/passwords? (don't|do not) match|password confirmation doesn't match/i)
    .first()
    .waitFor();
  await assertAnonymous(page, web);
  await submit(page, password);
  await page.getByRole('heading', { name: 'Tài khoản đã sẵn sàng' }).waitFor();
  const profile = await page.request.get(web.origin + '/api/v1/me');
  assert.equal(profile.status(), 200);
  const user = await profile.json();
  assert(user.email === email);
  assert.deepEqual(user.roles, ['STUDENT']);
}

async function checkDuplicate(browser, web, issuer) {
  const duplicate = await newPage(browser);
  await startRegistration(duplicate, web, issuer);
  await duplicate.locator('#kc-register-form [type="submit"]').click();
  await duplicate
    .getByText(
      /email already exists|email is already in use|email is already associated with an existing account/i,
    )
    .first()
    .waitFor();
  await assertAnonymous(duplicate, web);
}

if (import.meta.main)
  await test(
    'registration requires fresh email verification and grants only STUDENT',
    { timeout: 90000 },
    async (t) => {
      const { browser, web, issuer } = await startAuthBrowser(t);
      const page = await newPage(browser);
      let stage = 'registration form';
      try {
        await startRegistration(page, web, issuer);
        await page.locator('#email').fill('missing-domain');
        await page.locator('#kc-register-form [type="submit"]').click();
        await page
          .locator('#email:invalid, #email[aria-invalid="true"], #input-error-email')
          .first()
          .waitFor();
        await assertAnonymous(page, web);
        await page.locator('#email').fill(email);
        stage = 'email verification required';
        await page.locator('#kc-register-form [type="submit"]').click();
        const first = await verificationMail(issuer);
        await assertAnonymous(page, web);

        stage = 'expired link';
        await wait(resendCooldownMs + 1000);
        await checkRejectedLink(browser, web, first.link, /expired/i);

        stage = 'resend';
        await page.getByRole('link', { name: /click here/i }).click();
        const resent = await verificationMail(issuer, first.id);
        assert(first.link !== resent.link);
        await assertAnonymous(page, web);

        stage = 'verified profile';
        await verifyStudent(page, web, resent.link);

        stage = 'replay';
        await checkRejectedLink(
          browser,
          web,
          resent.link,
          /verified already|already verified|already been used|invalid action/i,
        );

        stage = 'duplicate registration';
        await checkDuplicate(browser, web, issuer);
      } catch (error) {
        const line = error.stack?.match(/registration\.integration\.mjs:(\d+)/)?.[1];
        throw new Error(`Registration failed at ${stage} (${error.name}, line ${line})`);
      }
    },
  );
