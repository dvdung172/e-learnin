import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { CompactEncrypt, compactDecrypt } from 'jose';
import { ApiProblem } from '../../http/problem.ts';

export const sessionCookie = 'elearn_session';
export const browserCookie = 'elearn_login';
export const csrfCookie = 'elearn_csrf';
export const flowSeconds = 300;

export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function csrfFor(token: string): string {
  return createHmac('sha256', Buffer.from(token, 'base64url'))
    .update('elearn-csrf-v1')
    .digest('base64url');
}

export function requireCsrf(token: string, header: unknown): void {
  if (
    !isSessionToken(header) ||
    !timingSafeEqual(Buffer.from(header), Buffer.from(csrfFor(token)))
  ) {
    throw new ApiProblem('FORBIDDEN');
  }
}

export async function sealRefresh(value: string, key: string): Promise<string> {
  return new CompactEncrypt(Buffer.from(value))
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(Buffer.from(key, 'hex'));
}

export async function openRefresh(value: string, key: string): Promise<string> {
  const result = await compactDecrypt(value, Buffer.from(key, 'hex'), {
    keyManagementAlgorithms: ['dir'],
    contentEncryptionAlgorithms: ['A256GCM'],
  });
  return new TextDecoder().decode(result.plaintext);
}
