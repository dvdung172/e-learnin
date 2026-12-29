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
export const labels: Record<Role, string> = {
  STUDENT: 'Học viên',
  INSTRUCTOR: 'Giảng viên',
  REVIEWER: 'Kiểm duyệt viên',
  OPERATOR: 'Vận hành',
  ADMIN: 'Quản trị viên',
};

export async function currentUser(signal: AbortSignal): Promise<Profile | null> {
  try {
    return await request('/me', profile, { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function login(returnTo: string, signal: AbortSignal): Promise<void> {
  const result = await request('/auth/login', z.object({ authorizationUrl: z.url() }), {
    body: { returnTo },
    signal,
  });
  const url = new URL(result.authorizationUrl);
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
    throw new UserError('Địa chỉ đăng nhập không hợp lệ.');
  if (!signal.aborted) location.assign(url.href);
}

export function logout(signal: AbortSignal): Promise<void> {
  return request('/auth/logout', z.undefined(), { body: {}, signal });
}
