import { z } from 'zod';
import { UserError } from './error.ts';

const problem = z.object({ code: z.string(), status: z.number().int() });
const messages: Record<number, string> = {
  400: 'Dữ liệu gửi đi chưa hợp lệ.',
  401: 'Phiên đăng nhập đã hết hạn.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy nội dung hoặc dịch vụ chưa được triển khai.',
  409: 'Dữ liệu đã thay đổi hoặc video chưa sẵn sàng.',
  410: 'Phiên tải đã hết hạn.',
  412: 'Bản nháp đã thay đổi. Hãy kiểm tra lại phiên bản.',
  413: 'Tệp vượt giới hạn cho phép.',
  415: 'Định dạng tệp chưa được hỗ trợ.',
  422: 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.',
  429: 'Quá nhiều yêu cầu. Vui lòng chờ rồi thử lại.',
  503: 'Dịch vụ tạm thời không khả dụng.',
};
export class ApiError extends UserError {
  readonly status: number;
  readonly code?: string | undefined;
  constructor(status: number, code?: string) {
    super(
      code === 'IDP_UNAVAILABLE'
        ? 'Dịch vụ đăng nhập chưa sẵn sàng.'
        : code === 'INVALID_PROFILE'
          ? 'Tên hiển thị không hợp lệ hoặc đang để trống.'
          : (messages[status] ?? 'Yêu cầu không thành công. Vui lòng thử lại.'),
    );
    this.status = status;
    this.code = code;
  }
}

function applyCsrf(path: string, headers: Headers): void {
  if (['/auth/login', '/auth/register', '/auth/forgot-password'].includes(path)) return;
  const cookie = document.cookie.split('; ').find((value) => value.startsWith('elearn_csrf='));
  if (cookie) headers.set('X-CSRF-Token', cookie.slice('elearn_csrf='.length));
  else if (path !== '/auth/logout') throw new ApiError(401);
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  idempotencyKey?: string;
  version?: string;
}

function optionsFor(path: string, options: Options): RequestInit {
  const headers = new Headers();
  const init: RequestInit = {
    headers,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: options.signal ?? null,
  };
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET');
  if (method !== 'GET') {
    init.method = method;
    applyCsrf(path, headers);
  }
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
    headers.set('Content-Type', 'application/json');
  }
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  if (options.version) headers.set('If-Match', options.version);
  return init;
}

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: Options = {},
): Promise<T> {
  const init = optionsFor(path, options);
  const response = await fetch('/api/v1' + path, init).catch((error: unknown) => {
    if (options.signal?.aborted) throw error;
    throw new UserError('Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.');
  });
  const data: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, problem.safeParse(data).data?.code);
  const result = schema.safeParse(data);
  if (!result.success) throw new UserError('Phản hồi không đúng định dạng. Vui lòng thử lại.');
  return result.data;
}
