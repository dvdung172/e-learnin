import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const baseUser = {
  id: randomUUID(),
  email: 'student@example.invalid',
  displayName: 'Học viên mẫu',
  roles: ['STUDENT', 'INSTRUCTOR'],
};

async function signIn(page: Page, initialName = baseUser.displayName): Promise<void> {
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { ...baseUser, displayName: initialName } });
    }
    return route.fallback();
  });
  await page
    .context()
    .addCookies([{ name: 'elearn_csrf', value: randomUUID(), url: 'http://127.0.0.1:24173' }]);
}

test('profile displays read-only fields, trims updates, and syncs sidebar and dashboard', async ({
  page,
}) => {
  await signIn(page);
  let patchedBody: unknown;
  let csrfHeader: string | undefined;
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() === 'PATCH') {
      patchedBody = route.request().postDataJSON();
      csrfHeader = route.request().headers()['x-csrf-token'];
      return route.fulfill({ json: { id: baseUser.id, displayName: 'Nguyễn Văn A' } });
    }
    return route.fallback();
  });

  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ cá nhân' })).toBeVisible();
  await expect(page.getByText(baseUser.email)).toBeVisible();
  await expect(page.locator('dl').getByText('Học viên, Giảng viên')).toBeVisible();
  const input = page.getByLabel('Họ và tên');
  await expect(input).toHaveValue(baseUser.displayName);

  await input.fill('   Nguyễn Văn A   ');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

  await expect(page.getByRole('status')).toHaveText('Đã cập nhật tên hiển thị.');
  expect(patchedBody).toEqual({ displayName: 'Nguyễn Văn A' });
  expect(csrfHeader).toBeTruthy();
  await expect(input).toHaveValue('Nguyễn Văn A');
  await expect(page.locator('aside').getByText('Nguyễn Văn A')).toBeVisible();

  await page.getByRole('link', { name: 'Tổng quan' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Xin chào, Nguyễn Văn A!');
});

test('profile validates empty and overly long names without calling PATCH', async ({ page }) => {
  await signIn(page);
  let patchCount = 0;
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() === 'PATCH') {
      patchCount += 1;
      return route.fulfill({ status: 500 });
    }
    return route.fallback();
  });

  await page.goto('/profile');
  const input = page.getByLabel('Họ và tên');
  const submit = page.getByRole('button', { name: 'Lưu thay đổi' });

  await input.fill('   ');
  await submit.click();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  const errorId = await input.getAttribute('aria-describedby');
  expect(errorId).toBeTruthy();
  await expect(page.locator(`#${errorId}`)).toHaveText('Vui lòng nhập tên hiển thị.');
  expect(patchCount).toBe(0);

  await input.fill('A'.repeat(121));
  await submit.click();
  await expect(page.locator(`#${errorId}`)).toHaveText('Tên hiển thị không vượt quá 120 ký tự.');
  expect(patchCount).toBe(0);
});

test('profile shows alert on 422 INVALID_PROFILE and network error and allows retry', async ({
  page,
}) => {
  await signIn(page);
  let attempt = 0;
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    attempt += 1;
    if (attempt === 1) {
      return route.fulfill({
        status: 422,
        json: { code: 'INVALID_PROFILE', status: 422 },
      });
    }
    if (attempt === 2) return route.abort();
    return route.fulfill({ json: { id: baseUser.id, displayName: 'Tên Mới' } });
  });

  await page.goto('/profile');
  const input = page.getByLabel('Họ và tên');
  const submit = page.getByRole('button', { name: 'Lưu thay đổi' });

  await input.fill('Tên Mới');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText(
    'Tên hiển thị không hợp lệ hoặc đang để trống.',
  );

  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Không kết nối được máy chủ');

  await submit.click();
  await expect(page.getByRole('status')).toHaveText('Đã cập nhật tên hiển thị.');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await input.fill('Tên Mới 2');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('profile disables submit button while request is in flight', async ({ page }) => {
  await signIn(page);
  let release: (() => void) | undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/me', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    await pending;
    return route.fulfill({ json: { id: baseUser.id, displayName: 'Đang lưu xong' } });
  });

  await page.goto('/profile');
  await page.getByLabel('Họ và tên').fill('Đang lưu xong');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

  const busyButton = page.getByRole('button', { name: 'Đang lưu…' });
  await expect(busyButton).toBeDisabled();

  release?.();
  await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeEnabled();
  await expect(page.getByRole('status')).toHaveText('Đã cập nhật tên hiển thị.');
});

test('profile supports keyboard submission and small viewport without overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page);
  await page.route('**/api/v1/me', (route) => {
    if (route.request().method() === 'PATCH') {
      return route.fulfill({ json: { id: baseUser.id, displayName: 'Tên Bàn Phím' } });
    }
    return route.fallback();
  });

  await page.goto('/profile');
  const input = page.getByLabel('Họ và tên');
  await input.focus();
  await input.fill('Tên Bàn Phím');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('status')).toHaveText('Đã cập nhật tên hiển thị.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
