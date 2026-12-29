import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:24173';
export default defineConfig({
  testDir: 'test',
  outputDir: '../../.tools/web-browser-results',
  workers: 1,
  reporter: 'list',
  use: { baseURL, channel: 'chrome', locale: 'vi-VN' },
  webServer: {
    command: 'pnpm dev',
    url: baseURL,
    env: { AUTH_WEB_ORIGIN: baseURL, WEB_UPLOAD_ORIGIN: 'https://bucket.example.invalid' },
  },
});
