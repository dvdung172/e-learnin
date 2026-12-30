import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const env = process.env;
const web = new URL(env.AUTH_WEB_ORIGIN);
const issuer = new URL(env.AUTH_ISSUER);
const callback = new URL(env.AUTH_CALLBACK_URL);
assert.equal(env.NODE_ENV, 'development');
assert.equal(env.AUTH_ENABLED, 'true');
assert.equal(env.AUTH_LOCAL_HTTP, 'true');
assert.equal(env.API_HOST ?? '127.0.0.1', '127.0.0.1');
assert.equal(env.API_DB_HOST ?? '127.0.0.1', '127.0.0.1');
for (const url of [web, issuer, callback]) {
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.protocol, 'http:');
}
assert(env.LOCAL_AUTH_TEST_PASSWORD);

async function ready(api) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (api.exitCode !== null) throw new Error('Local API stopped');
    const response = await fetch(callback.origin + '/health/ready', {
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    }).catch(() => null);
    if (response?.ok) return;
    await wait(250);
  }
  throw new Error('Local API did not become ready');
}

export async function startAuthBrowser(t) {
  const api = spawn(process.execPath, ['../api/dist/main.js'], { stdio: 'ignore' });
  t.after(() => {
    api.kill('SIGTERM');
  });
  await ready(api);
  const server = await preview();
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  return { browser, web, issuer };
}

if (import.meta.main)
  await test('browser uses local Keycloak, restores profile and signs out', async (t) => {
    const { browser } = await startAuthBrowser(t);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(web.origin + '/profile');
    await page.getByRole('button', { name: 'Đăng nhập' }).waitFor();
    await page.screenshot({ path: 'test-results/login.png' });
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await page.locator('#username').waitFor();
    assert.equal(new URL(page.url()).origin, issuer.origin);
    await page.locator('#username').fill('local-student@example.invalid');
    await page.locator('#password').fill(env.LOCAL_AUTH_TEST_PASSWORD);
    await page.locator('#kc-login').click();
    await page.getByText('local-student@example.invalid').waitFor();
    assert(page.url() === web.origin + '/profile');
    await page.getByRole('link', { name: 'Tổng quan' }).click();
    await page.getByRole('heading', { name: /Xin chào/ }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: /Xin chào/ }).waitFor();
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await page.getByRole('button', { name: 'Đăng nhập' }).waitFor();
    assert.equal((await page.request.get(web.origin + '/api/v1/me')).status(), 401);
  });
