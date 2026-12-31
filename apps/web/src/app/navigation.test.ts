import { describe, expect, it } from 'vitest';
import { pages, permitted, returnDestination } from './navigation.ts';
import type { Role } from '../features/identity/session.ts';

const access: Record<Role, string[]> = {
  STUDENT: ['/player'],
  INSTRUCTOR: ['/upload', '/status', '/player'],
  REVIEWER: ['/status', '/player'],
  OPERATOR: ['/status'],
  ADMIN: [],
};
describe('navigation permissions', () => {
  for (const role of ['STUDENT', 'INSTRUCTOR', 'REVIEWER', 'OPERATOR', 'ADMIN'] as const) {
    it('limits tools for ' + role, () => {
      expect(pages.filter((page) => permitted(page, [role])).map((page) => page.path)).toEqual([
        '/',
        ...access[role],
        '/profile',
      ]);
    });
  }
  it('combines roles without making an administrator an instructor', () => {
    expect(
      pages
        .filter((page) => permitted(page, ['ADMIN', 'STUDENT', 'OPERATOR']))
        .map((page) => page.path),
    ).toEqual(['/', '/status', '/player', '/profile']);
  });
});

describe('login return destination', () => {
  it('retains only the validated video filter on a known page', () => {
    const path = '/status?videoId=9afcc6b7-17d4-4214-92ef-f826d98064ac';
    expect(returnDestination(path + '&extra=ignored')).toBe(path);
    expect(returnDestination('/status?videoId=invalid')).toBe('/status');
    expect(returnDestination('/profile?extra=ignored')).toBe('/profile');
  });

  it('rejects unknown routes, external destinations and non-string state', () => {
    for (const path of ['/unknown', '//other.example.invalid', { path: '/profile' }, null]) {
      expect(returnDestination(path)).toBe('/');
    }
  });
});
