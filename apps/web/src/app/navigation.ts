import { z } from 'zod';
import { ChartNoAxesCombined, CloudUpload, LayoutGrid, MonitorPlay, UserRound } from 'lucide-react';
import type { Role } from '../features/identity/session.ts';

export const pages = [
  { path: '/', title: 'Tổng quan', icon: LayoutGrid, roles: [] },
  { path: '/upload', title: 'Tải video lên', icon: CloudUpload, roles: ['INSTRUCTOR'] },
  {
    path: '/status',
    title: 'Trạng thái xử lý',
    icon: ChartNoAxesCombined,
    roles: ['INSTRUCTOR', 'REVIEWER', 'OPERATOR'],
  },
  {
    path: '/player',
    title: 'Trình phát video',
    icon: MonitorPlay,
    roles: ['STUDENT', 'INSTRUCTOR', 'REVIEWER'],
  },
  { path: '/profile', title: 'Hồ sơ cá nhân', icon: UserRound, roles: [] },
];
export function permitted(page: (typeof pages)[number], roles: Role[]): boolean {
  return !page.roles.length || roles.some((role) => page.roles.includes(role));
}

export function returnDestination(path: unknown): string {
  if (typeof path !== 'string') return '/';
  const [pathname, search] = path.split('?');
  if (!pathname || !pages.some((page) => page.path === pathname)) return '/';
  if (pathname !== '/status') return pathname;
  const id = z.uuid().safeParse(new URLSearchParams(search).get('videoId'));
  return id.success ? '/status?videoId=' + id.data : pathname;
}
