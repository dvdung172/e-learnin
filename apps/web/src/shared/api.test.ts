import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, request } from './api.ts';

const responseSchema = z.object({ ok: z.boolean() });

describe('api request helper', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('document', { cookie: 'elearn_csrf=token-123' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends PATCH with JSON body and CSRF header', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await request('/me', responseSchema, {
      method: 'PATCH',
      body: { displayName: 'New Name' },
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/me');
    expect(init?.method).toBe('PATCH');
    expect(init?.body).toBe(JSON.stringify({ displayName: 'New Name' }));
    const headers = init?.headers;
    expect(headers).toBeInstanceOf(Headers);
    expect((headers as Headers).get('Content-Type')).toBe('application/json');
    expect((headers as Headers).get('X-CSRF-Token')).toBe('token-123');
  });

  it('attaches CSRF header on DELETE and PATCH without a body', async () => {
    for (const method of ['DELETE', 'PATCH'] as const) {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await request('/items/1', z.undefined(), { method });
      const [, init] = fetchMock.mock.calls.at(-1) ?? [];
      expect(init?.method).toBe(method);
      expect(init?.body).toBeUndefined();
      const headers = init?.headers as Headers;
      expect(headers.get('X-CSRF-Token')).toBe('token-123');
      expect(headers.get('Content-Type')).toBeNull();
    }
  });

  it('rejects mutating requests without CSRF cookie', async () => {
    vi.stubGlobal('document', { cookie: '' });
    await expect(request('/me', responseSchema, { method: 'PATCH' })).rejects.toMatchObject({
      name: 'Error',
      status: 401,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 422 responses to ApiError with code and Vietnamese message', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'VALIDATION_ERROR', status: 422 }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const generic = await request('/me', responseSchema, {
      method: 'PATCH',
      body: { displayName: 'x' },
    }).catch((error: unknown) => error);
    expect(generic).toBeInstanceOf(ApiError);
    expect((generic as ApiError).status).toBe(422);
    expect((generic as ApiError).code).toBe('VALIDATION_ERROR');
    expect((generic as ApiError).message).toBe('Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.');

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'INVALID_PROFILE', status: 422 }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const invalidProfile = await request('/me', responseSchema, {
      method: 'PATCH',
      body: { displayName: '   ' },
    }).catch((error: unknown) => error);
    expect(invalidProfile).toBeInstanceOf(ApiError);
    expect((invalidProfile as ApiError).status).toBe(422);
    expect((invalidProfile as ApiError).code).toBe('INVALID_PROFILE');
    expect((invalidProfile as ApiError).message).toBe(
      'Tên hiển thị không hợp lệ hoặc đang để trống.',
    );
  });
});
