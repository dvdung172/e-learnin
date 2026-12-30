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
import { Account, Dashboard, Layout } from './app/Layout.tsx';
import { pages, permitted } from './app/navigation.ts';
import { Login } from './features/identity/Login.tsx';
import { Register, RegistrationComplete } from './features/identity/Register.tsx';
import { currentUser, registrationReturn } from './features/identity/session.ts';
import type { Profile } from './features/identity/session.ts';
import { ApiError } from './shared/api.ts';
import { Failure, Loading } from './shared/ui/Feedback.tsx';
import './theme.css';

const Upload = lazy(() => import('./features/video/Upload.tsx'));
const Status = lazy(() => import('./features/video/Status.tsx'));
const Player = lazy(() => import('./features/video/Player.tsx'));
const session = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchInterval: 60000 } },
});

function onError(error: Error): void {
  if (error instanceof ApiError && error.status === 401) session.setQueryData(['me'], null);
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
      return <Account user={user} />;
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

function App(): ReactElement {
  const { pathname } = useLocation();
  const result = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => currentUser(signal) });
  if (result.isPending) return <Loading />;
  if (result.isError)
    return (
      <main className="mx-auto max-w-md p-6">
        <Failure error={result.error} retry={() => void result.refetch()} />
      </main>
    );
  if (pathname === registrationReturn) {
    return result.data ? <RegistrationComplete user={result.data} /> : <Register expired />;
  }
  if (pathname === '/register') return result.data ? <Navigate replace to="/" /> : <Register />;
  if (!result.data)
    return <Login returnTo={pages.some((page) => page.path === pathname) ? pathname : '/'} />;
  if (pathname === '/login') return <Navigate replace to="/" />;
  return (
    <Workspace
      user={result.data}
      path={pathname}
      key={JSON.stringify([result.data.id, result.data.roles])}
    />
  );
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
