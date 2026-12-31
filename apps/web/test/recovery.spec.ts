import { expect, test } from '@playwright/test';

test('password recovery uses Keycloak and handles outages without collecting email', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401 }));
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Quên mật khẩu?' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Khôi phục mật khẩu' })).toBeFocused();
  await expect(page.getByText(/Forgot Password/)).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  let attempt = 0;
  await page.route('**/api/v1/auth/forgot-password', (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ returnTo: '/profile' });
    expect(route.request().headers()['x-csrf-token']).toBeUndefined();
    attempt += 1;
    if (attempt === 1)
      return route.fulfill({ status: 503, json: { code: 'IDP_UNAVAILABLE', status: 503 } });
    const prompt = attempt === 2 ? 'create' : 'login';
    return route.fulfill({
      json: {
        authorizationUrl:
          'https://other.example.invalid/protocol/openid-connect/auth?prompt=' + prompt,
      },
    });
  });
  await page.keyboard.press('Tab');
  const button = page.getByRole('button', { name: 'Tiếp tục với Keycloak' });
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('chưa sẵn sàng');
  await button.click();
  await expect(alert).toContainText('khôi phục mật khẩu không hợp lệ');
  await button.click();
  await expect(alert).toContainText('xác thực không hợp lệ');
  await page.getByRole('link', { name: 'Quay lại đăng nhập' }).click();
  await expect(page).toHaveURL(/\/profile$/);
});
