import { z } from 'zod';
import { ApiError, request } from '../../shared/api.ts';
import { UserError } from '../../shared/error.ts';

const role = z.enum(['STUDENT', 'INSTRUCTOR', 'REVIEWER', 'OPERATOR', 'ADMIN']);
const profile = z.object({
  id: z.uuid(),
  displayName: z.string().min(1),
  email: z.email(),
  roles: z.array(role),
});
export type Profile = z.infer<typeof profile>;
export type Role = z.infer<typeof role>;
export const displayNameMaxLength = 120;
const labels: Record<Role, string> = {
  STUDENT: 'Học viên',
  INSTRUCTOR: 'Giảng viên',
  REVIEWER: 'Kiểm duyệt viên',
  OPERATOR: 'Vận hành',
  ADMIN: 'Quản trị viên',
};

export function formatRoles(userRoles: readonly Role[]): string {
  return userRoles.map((value) => labels[value]).join(', ') || 'Chưa được cấp vai trò';
}

export async function currentUser(signal: AbortSignal): Promise<Profile | null> {
  try {
    return await request('/me', profile, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function updateDisplayName(
  displayName: string,
  signal: AbortSignal,
): Promise<{ id: string; displayName: string }> {
  return request('/me', z.object({ id: z.uuid(), displayName: z.string().min(1) }), {
    method: 'PATCH',
    body: { displayName },
    signal,
  });
}

export const registrationReturn = '/register/complete';

export function login(returnTo: string, signal: AbortSignal): Promise<void> {
  return authorize('/auth/login', returnTo, signal);
}

export function forgotPassword(returnTo: string, signal: AbortSignal): Promise<void> {
  return authorize('/auth/forgot-password', returnTo, signal);
}

export function register(_: void, signal: AbortSignal): Promise<void> {
  return authorize('/auth/register', registrationReturn, signal);
}

async function authorize(
  path: '/auth/login' | '/auth/register' | '/auth/forgot-password',
  returnTo: string,
  signal: AbortSignal,
): Promise<void> {
  const result = await request(path, z.object({ authorizationUrl: z.url() }), {
    body: { returnTo },
    signal,
  });
  const url = new URL(result.authorizationUrl);
  if (path === '/auth/register' && url.searchParams.getAll('prompt').join(' ') !== 'create')
    throw new UserError('Địa chỉ đăng ký không hợp lệ.');
  if (path === '/auth/forgot-password' && url.searchParams.getAll('prompt').join(' ') !== 'login')
    throw new UserError('Địa chỉ khôi phục mật khẩu không hợp lệ.');
  validateIssuer(url);
  if (!signal.aborted) location.assign(url.href);
}

function validateIssuer(url: URL): void {
  const local =
    location.protocol === 'http:' &&
    ['127.0.0.1', 'localhost'].includes(url.hostname) &&
    url.protocol === 'http:';
  if (
    (url.protocol !== 'https:' && !local) ||
    url.username ||
    url.password ||
    url.origin + url.pathname !== import.meta.env['AUTH_ISSUER'] + '/protocol/openid-connect/auth'
  )
    throw new UserError('Địa chỉ xác thực không hợp lệ.');
}

export function logout(signal: AbortSignal): Promise<void> {
  return request('/auth/logout', z.undefined(), { body: {}, signal });
}
