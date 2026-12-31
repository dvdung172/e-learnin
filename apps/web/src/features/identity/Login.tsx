import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import { login } from './session.ts';

export function Brand(): ReactElement {
  return (
    <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
      <img src="/mark.svg" width="38" height="38" alt="" />
      E-Learning
    </div>
  );
}

export function IdentityLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <main className="login-shell">
      <section className="flex flex-col px-7 py-7 md:p-12 lg:px-16">
        <Brand />
        <div className="mx-auto my-auto w-full max-w-100 py-12">{children}</div>
        <small className="hidden text-muted-foreground md:block">
          Nền tảng học trực tuyến E-Learning
        </small>
      </section>
      <aside className="welcome-art">
        <img alt="" src="/study.svg" width="660" height="570" />
        <div>
          <h2 className="text-2xl font-bold tracking-tight lg:text-3xl">Học theo nhịp của bạn</h2>
          <p className="mx-auto mt-3 max-w-86 text-[15px] leading-6 text-indigo-950/75">
            Xem bài giảng, ôn lại kiến thức và tiếp tục từ nơi bạn đã dừng.
          </p>
        </div>
      </aside>
    </main>
  );
}

export function Login({ returnTo, expired }: { returnTo: string; expired: boolean }): ReactElement {
  const signIn = useAction(login);
  const navigate = useNavigate();
  return (
    <IdentityLayout>
      <h1 className="text-[clamp(2rem,3.1vw,3rem)] font-bold leading-tight tracking-[-0.045em]">
        {expired ? 'Phiên đăng nhập đã hết hạn' : 'Chào mừng bạn!'}
      </h1>
      <p role={expired ? 'alert' : undefined} className="mt-4 leading-7 text-muted-foreground">
        {expired
          ? 'Đăng nhập lại để trở về trang đang mở nếu bạn vẫn có quyền truy cập.'
          : 'Đăng nhập để tiếp tục học tập và truy cập không gian của bạn.'}
      </p>
      <Button
        disabled={signIn.isPending}
        className="mt-9 min-h-14 w-full justify-between px-6 text-base"
        onClick={() => signIn.mutate(returnTo)}
      >
        {signIn.isPending ? 'Đang chuyển hướng…' : expired ? 'Đăng nhập lại' : 'Đăng nhập'}
        <ArrowRight aria-hidden />
      </Button>
      <Button
        variant="outline"
        disabled={signIn.isPending}
        className="mt-3 min-h-14 w-full text-base"
        onClick={() => void navigate('/register')}
      >
        Đăng ký
      </Button>
      {signIn.isError && <Failure error={signIn.error} />}
      <Link
        to="/forgot-password"
        state={returnTo}
        className="mt-2 block py-3 text-center text-sm font-semibold text-primary hover:underline"
      >
        Quên mật khẩu?
      </Link>
      <p className="mt-5 flex items-center gap-2 text-[13px] text-muted-foreground">
        <ShieldCheck aria-hidden size={18} />
        Đăng nhập an toàn qua Keycloak
      </p>
    </IdentityLayout>
  );
}
