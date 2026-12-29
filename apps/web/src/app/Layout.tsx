import { ArrowUpRight, LogOut } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { Brand } from '../features/identity/Login.tsx';
import { labels, logout } from '../features/identity/session.ts';
import type { Profile } from '../features/identity/session.ts';
import { Button } from '../shared/ui/Button.tsx';
import { Failure } from '../shared/ui/Feedback.tsx';
import { useAction } from '../shared/useAction.ts';
import { pages, permitted } from './navigation.ts';

function roles(user: Profile): string {
  return user.roles.map((role) => labels[role]).join(', ') || 'Chưa được cấp vai trò';
}

function Navigation({ user }: { user: Profile }): ReactElement {
  return (
    <nav aria-label="Điều hướng chính" className="flex flex-wrap gap-1 lg:flex-col">
      {pages
        .filter((page) => permitted(page, user.roles))
        .map(({ path, title, icon: Icon }) => (
          <NavLink
            key={path}
            end
            to={path}
            className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground hover:bg-secondary aria-[current=page]:bg-secondary aria-[current=page]:text-primary"
          >
            <Icon size={18} aria-hidden />
            {title}
          </NavLink>
        ))}
    </nav>
  );
}

export function Layout({ user, children }: { user: Profile; children: ReactNode }): ReactElement {
  const signOut = useAction(async (_: void, signal) => {
    await logout(signal);
    if (!signal.aborted) window.location.replace('/login');
  });
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[17rem_1fr]">
      <a className="sr-only focus:not-sr-only" href="#content">
        Đến nội dung
      </a>
      <aside className="flex flex-col gap-4 border-border bg-white p-5 lg:gap-10 lg:border-r lg:py-9">
        <div className="flex items-center justify-between lg:px-3">
          <Brand />
          <Button
            className="lg:hidden"
            variant="ghost"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
            aria-label="Đăng xuất"
          >
            <LogOut aria-hidden />
          </Button>
        </div>
        <Navigation user={user} />
        <div className="mt-auto hidden border-t border-border pt-5 lg:block">
          <p className="font-semibold">{user.displayName}</p>
          <p className="my-2 text-sm text-muted-foreground">{roles(user)}</p>
          <Button
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
            variant="ghost"
            className="px-0"
          >
            <LogOut aria-hidden />
            Đăng xuất
          </Button>
        </div>
        {signOut.isError && <Failure error={signOut.error} />}
      </aside>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl min-w-0 px-5 py-8 sm:p-12 lg:py-16"
      >
        {children}
      </main>
    </div>
  );
}

export function Dashboard({ user }: { user: Profile }): ReactElement {
  return (
    <>
      <div className="relative flex min-h-56 items-center overflow-hidden rounded-3xl bg-[#e8e7ff] p-7 sm:p-10">
        <div className="sm:w-3/5">
          <p className="mb-4 font-semibold text-primary">{roles(user)}</p>
          <h1>Xin chào, {user.displayName}!</h1>
        </div>
        <img alt="" src="/study.svg" className="absolute right-2 hidden w-2/5 sm:block" />
      </div>
      <h2 className="mt-10 mb-5 text-xl font-semibold">Truy cập nhanh</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {pages
          .slice(1)
          .filter((page) => permitted(page, user.roles))
          .map(({ path, title, icon: Icon }) => (
            <Link
              key={path}
              to={path}
              className="panel flex items-center gap-4 font-semibold hover:border-primary"
            >
              <Icon className="text-primary" aria-hidden />
              {title}
              <ArrowUpRight className="ml-auto" size={18} aria-hidden />
            </Link>
          ))}
      </div>
    </>
  );
}

export function Account({ user }: { user: Profile }): ReactElement {
  return (
    <>
      <h1>Hồ sơ cá nhân</h1>
      <dl className="panel mt-8 grid gap-5">
        {Object.entries({
          'Họ và tên': user.displayName,
          Email: user.email,
          'Vai trò': roles(user),
        }).map(([label, value]) => (
          <div key={label}>
            <dt className="mb-1 text-sm text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
