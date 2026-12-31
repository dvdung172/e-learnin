import { StrictMode, lazy, Suspense, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { createBrowserRouter, Link, Navigate, RouterProvider, useLocation } from 'react-router';
import { Dashboard, Layout } from './app/Layout.tsx';
import { pages, permitted, returnDestination } from './app/navigation.ts';
import { ForgotPassword } from './features/identity/ForgotPassword.tsx';
import { Login } from './features/identity/Login.tsx';
import { Profile as ProfilePage } from './features/identity/Profile.tsx';
import { Register, RegistrationComplete } from './features/identity/Register.tsx';
import { currentUser, registrationReturn } from './features/identity/session.ts';
import type { Profile } from './features/identity/session.ts';
import { ApiError } from './shared/api.ts';
import { Failure, Loading } from './shared/ui/Feedback.tsx';
import './theme.css';

const Upload = lazy(() => import('./features/video/Upload.tsx'));
const Status = lazy(() => import('./features/video/Status.tsx'));
const Player = lazy(() => import('./features/video/Player.tsx'));
const sessionCheckMs = 60000;
const session = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchInterval: sessionCheckMs } },
});

function onError(error: Error): void {
  if (error instanceof ApiError && error.status === 401) {
    void session.cancelQueries({ queryKey: ['me'] });
    session.setQueryData(['me'], 'expired');
  }
}

function updateDisplayNameCache(displayName: string): void {
  session.setQueryData<Profile | 'expired' | null>(['me'], (current) =>
    current && current !== 'expired' ? { ...current, displayName } : current,
  );
}

function Page({ path, user }: { path: string; user: Profile }): ReactElement {
  const page = pages.find((item) => item.path === path);
  if (!page || !permitted(page, user.roles)) {
    return (
      <>
        <h1>{page ? 'Bạn không có quyền truy cập' : 'Không tìm thấy trang'}</h1>
        <Link className="mt-6 block text-primary underline" to="/">
          Về tổng quan
        </Link>
      </>
    );
  }
  switch (path) {
    case '/profile':
      return <ProfilePage user={user} onUpdated={updateDisplayNameCache} />;
    case '/upload':
      return <Upload />;
    case '/status':
      return <Status />;
    case '/player':
      return <Player roles={user.roles} />;
    default:
      return <Dashboard user={user} />;
  }
}

function Workspace({ user, path }: { user: Profile; path: string }): ReactElement {
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError }),
        mutationCache: new MutationCache({ onError }),
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      }),
  );
  useEffect(() => () => client.clear(), [client]);
  useEffect(() => {
    document.getElementById('content')?.focus({ preventScroll: true });
  }, [path]);
  return (
    <QueryClientProvider client={client}>
      <Layout user={user}>
        <Suspense fallback={<Loading />}>
          <Page path={path} user={user} />
        </Suspense>
      </Layout>
    </QueryClientProvider>
  );
}

function Guest({ expired }: { expired: boolean }): ReactElement {
  const location = useLocation();
  if (location.pathname === '/forgot-password')
    return <ForgotPassword returnTo={returnDestination(location.state)} />;
  if (location.pathname === registrationReturn) return <Register expired />;
  if (location.pathname === '/register') return <Register />;
  return (
    <Login returnTo={returnDestination(location.pathname + location.search)} expired={expired} />
  );
}

function App(): ReactElement {
  const { pathname } = useLocation();
  const result = useQuery({
    queryKey: ['me'],
    queryFn: async ({ signal }): Promise<Profile | 'expired' | null> => {
      const profile = await currentUser(signal);
      return profile ?? (session.getQueryData(['me']) ? 'expired' : null);
    },
  });
  if (result.isPending) return <Loading />;
  if (result.isError)
    return (
      <main className="mx-auto max-w-md p-6">
        <Failure error={result.error} retry={() => void result.refetch()} />
      </main>
    );
  const user = result.data;
  if (!user || user === 'expired') return <Guest expired={user === 'expired'} />;
  if (pathname === registrationReturn) return <RegistrationComplete user={user} />;
  if (['/login', '/forgot-password', '/register'].includes(pathname))
    return <Navigate replace to="/" />;
  return <Workspace user={user} path={pathname} key={JSON.stringify([user.id, user.roles])} />;
}

const router = createBrowserRouter([
  {
    path: '*',
    element: <App />,
    errorElement: <Failure error={null} retry={() => location.reload()} />,
  },
]);
const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={session}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
