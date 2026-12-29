import { describe, expect, it } from 'vitest';
import { pages, permitted } from './navigation.ts';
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
