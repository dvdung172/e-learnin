import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';

const user = {
  id: randomUUID(),
  email: 'student@example.invalid',
  displayName: 'Học viên mẫu',
  roles: ['STUDENT'],
};
const videoId = randomUUID();
const expiresAt = new Date(Date.now() + 60000).toISOString();
const lessonId = randomUUID();

async function signIn(page: Page, role: string): Promise<void> {
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: { ...user, roles: [role] } }));
  await page
    .context()
    .addCookies([{ name: 'elearn_csrf', value: randomUUID(), url: 'http://127.0.0.1:24173' }]);
}

test('anonymous visitor can retry and start login by keyboard on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  let available = false;
  await page.route('**/api/v1/me', (route) =>
    available ? route.fulfill({ status: 401 }) : route.abort(),
  );
  await page.goto('/profile');
  await expect(page.getByRole('alert')).toContainText('Không kết nối');
  available = true;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  const button = page.getByRole('button', { name: 'Đăng nhập' });
  await expect(button).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.route('**/api/v1/auth/login', (route) => {
    expect(route.request().postDataJSON()).toEqual({ returnTo: '/profile' });
    return route.fulfill({
      json: {
        authorizationUrl:
          'https://other.example.invalid/realms/elearn/protocol/openid-connect/auth',
      },
    });
  });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('student direct navigation, focus, unknown route and logout', async ({ page }) => {
  await signIn(page, 'STUDENT');
  await page.goto('/upload');
  await expect(page.getByRole('heading')).toContainText('không có quyền');
  await expect(page.getByRole('link', { name: 'Tải video lên' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Hồ sơ cá nhân' }).click();
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByText(user.email)).toBeVisible();
  await page.goto('/unknown');
  await expect(page.getByRole('heading')).toHaveText('Không tìm thấy trang');
  await page.route('**/api/v1/auth/logout', async (route) => {
    expect(route.request().headers()['x-csrf-token']).toBeTruthy();
    await page.route('**/api/v1/me', (item) => item.fulfill({ status: 401 }));
    await route.fulfill({ status: 204 });
  });
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();
  await expect(page.getByText(user.displayName)).toHaveCount(0);
});

test('invalid profile is rejected and retried without exposing stale data', async ({ page }) => {
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({ json: { ...user, roles: ['OWNER'] } }),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('định dạng');
  await signIn(page, 'OPERATOR');
  await page.getByRole('button').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(user.displayName);
  await page.getByRole('navigation').getByText('Trạng thái xử lý').click();
  await page.route('**/status', (route) => route.fulfill({ status: 401 }));
  await page.getByLabel('Mã video').fill(videoId);
  await page.getByRole('button', { name: 'Tra cứu' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Đăng nhập lại');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.route('**/api/v1/auth/login', (route) => {
    expect(route.request().postDataJSON()).toEqual({ returnTo: '/status?videoId=' + videoId });
    return route.fulfill({ status: 429 });
  });
  await page.getByRole('button', { name: 'Đăng nhập lại' }).click();
  await expect(page.getByText(/Quá nhiều yêu cầu/)).toBeVisible();
  await signIn(page, 'STUDENT');
  await page.reload();
  await expect(page.getByRole('heading')).toContainText('không có quyền');
  await expect(page.getByLabel('Mã video')).toHaveCount(0);
});

async function uploadRoutes(page: Page, source: Buffer): Promise<void> {
  const sha256 = createHash('sha256').update(source).digest('hex');
  const sessionId = randomUUID();

  await page.route('**/videos/upload-session', (route) => {
    expect(route.request().headers()['if-match']).toBe('"7"');
    expect(route.request().postDataJSON()).toMatchObject({ sha256, lessonId });
    return route.fulfill({
      json: { videoId, sessionId, partBytes: 32, partCount: 1, lockVersion: 8, expiresAt },
    });
  });
  await page.route('**/parts/sign', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      fileSha256: sha256,
      parts: [{ sha256 }],
    });
    return route.fulfill({
      json: {
        parts: [{ partNo: 1, url: 'https://bucket.example.invalid/part', headers: {}, expiresAt }],
      },
    });
  });
  await page.route('https://bucket.example.invalid/part', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().headers()['cookie']).toBeUndefined();
    expect(route.request().postDataBuffer()).toEqual(source);

    return route.fulfill({
      headers: {
        etag: 'fixture',
        'access-control-allow-origin': 'http://127.0.0.1:24173',
        'access-control-expose-headers': 'etag',
      },
    });
  });
  await page.route('**/complete', (route) =>
    route.fulfill({ json: { videoId, state: 'UPLOADED', statusUrl: '/status' } }),
  );
  await page.route('**/videos/*/status', (route) =>
    route.fulfill({
      json: {
        videoId,
        state: 'PROCESSING',
        confirmedBytes: source.length,
        updatedAt: new Date().toISOString(),
      },
    }),
  );
}
test('direct upload hashes actual bytes and separates transfer from processing', async ({
  page,
}) => {
  await signIn(page, 'INSTRUCTOR');
  const source = Buffer.from('sample-file');
  await uploadRoutes(page, source);
  const sent = page.waitForRequest('https://bucket.example.invalid/part');
  await page.goto('/upload');
  await page.getByRole('button', { name: 'Tải video lên' }).click();
  await expect(page.getByRole('alert')).toHaveCount(4);
  await page.getByLabel('Mã bài học').fill(lessonId);
  await page.getByLabel('Mã bản nội dung').fill(randomUUID());
  await page.getByLabel('ETag').fill('"7"');
  await page
    .getByLabel('Tệp video')
    .setInputFiles({ name: 'test.mp4', mimeType: 'video/mp4', buffer: source });
  await page.getByRole('button', { name: 'Tải video lên' }).click();
  await expect(page.getByText('Đang xử lý', { exact: true })).toBeVisible();
  expect((await sent).method()).toBe('PUT');
});

test('plays local HLS in Chrome and releases the video when leaving', async ({ page }, info) => {
  const { execFileSync } = await import('node:child_process');
  const playlist = info.outputPath('stream.m3u8');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=24',
    '-t',
    '3',
    '-c:v',
    'libx264',
    '-f',
    'hls',
    playlist,
  ]);
  await signIn(page, 'STUDENT');
  await page.route('**/lessons/*/playback', (route) =>
    route.fulfill({ json: { videoId, manifestUrl: '/media/stream.m3u8', expiresAt } }),
  );
  await page.route('**/media/stream.m3u8', (route) =>
    route.fulfill({ path: playlist, contentType: 'application/vnd.apple.mpegurl' }),
  );
  await page.route('**/media/stream0.ts', (route) =>
    route.fulfill({ path: info.outputPath('stream0.ts'), contentType: 'video/mp2t' }),
  );
  await page.goto('/player');
  await page.getByLabel('Mã bài học').fill(lessonId);
  await page.getByLabel('Mã bản nội dung').fill(randomUUID());
  await page.getByRole('button', { name: 'Mở video' }).click();
  const video = page.locator('video');
  await video.evaluate(async (element: HTMLVideoElement) => {
    element.muted = true;
    await element.play();
  });
  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime))
    .toBeGreaterThan(0);
  const handle = await video.elementHandle();
  await page.getByRole('link', { name: 'Tổng quan' }).click();
  await expect(video).toHaveCount(0);
  expect(await handle?.evaluate((element) => element.getAttribute('src'))).toBeNull();
});

test('rejects external manifests without mounting a player', async ({ page }) => {
  await signIn(page, 'REVIEWER');
  await page.route('**/lessons/*/playback', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ mode: 'PREVIEW' });
    return route.fulfill({
      json: { videoId, manifestUrl: 'https://other.example.invalid/media/stream.m3u8', expiresAt },
    });
  });
  await page.goto('/player');
  await page.getByLabel('Mã bài học').fill(lessonId);
  await page.getByLabel('Mã bản nội dung').fill(randomUUID());
  await page.getByRole('button', { name: 'Mở video' }).click();
  await expect(page.getByRole('alert')).toContainText('định dạng');
  await expect(page.locator('video')).toHaveCount(0);
});

test('anonymous registration validates the redirect and supports retry by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401 }));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Đăng ký' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Tạo tài khoản học viên' })).toBeFocused();
  await expect(page.getByText(/chọn gửi lại/)).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  let unavailable = true;
  await page.route('**/api/v1/auth/register', (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ returnTo: '/register/complete' });
    expect(route.request().headers()['x-csrf-token']).toBeUndefined();
    if (unavailable) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: {
        authorizationUrl:
          'https://other.example.invalid/realms/elearn/protocol/openid-connect/auth?prompt=create',
      },
    });
  });
  await page.keyboard.press('Tab');
  const submit = page.getByRole('button', { name: 'Tiếp tục đăng ký' });
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('tạm thời');
  unavailable = false;
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('không hợp lệ');
  await page.getByRole('link', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();
});

test('registration completion requires a session and ordinary visits skip registration', async ({
  page,
}) => {
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401 }));
  await page.goto('/register/complete');
  await expect(page.getByRole('alert')).toContainText('Chưa có phiên');
  await signIn(page, 'STUDENT');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tài khoản đã sẵn sàng');
  await expect(page.getByText(user.email)).toBeVisible();
  await page.getByRole('link', { name: 'Về tổng quan' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(user.displayName);
  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(user.displayName);
});

test('logout still clears an expired session when the CSRF cookie has expired', async ({
  page,
}) => {
  await signIn(page, 'STUDENT');
  await page.goto('/profile');
  await expect(page.getByText(user.email)).toBeVisible();
  await page.context().clearCookies();
  await page.route('**/api/v1/auth/logout', async (route) => {
    expect(route.request().headers()['x-csrf-token']).toBeUndefined();
    await page.route('**/api/v1/me', (item) => item.fulfill({ status: 401 }));
    await route.fulfill({ status: 204 });
  });
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await expect(page.getByText(user.email)).toHaveCount(0);
});
