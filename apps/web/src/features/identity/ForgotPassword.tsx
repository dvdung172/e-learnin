import { ArrowRight } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import { IdentityLayout } from './Login.tsx';
import { forgotPassword } from './session.ts';

export function ForgotPassword({ returnTo }: { returnTo: string }): ReactElement {
  const recovery = useAction(forgotPassword);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <IdentityLayout>
      <h1 ref={title} tabIndex={-1} className="focus:outline-none">
        Khôi phục mật khẩu
      </h1>
      <ol className="my-6 list-decimal space-y-3 pl-5 leading-7 text-muted-foreground">
        <li>
          Trên trang đăng nhập Keycloak, chọn <strong>Quên mật khẩu?</strong> (Forgot Password?) rồi
          nhập email của bạn.
        </li>
        <li>
          Nếu email khớp với tài khoản, hãy mở liên kết trong thư để đặt mật khẩu mới. Nếu liên kết
          không hợp lệ, đã dùng hoặc hết hạn, hãy yêu cầu liên kết mới.
        </li>
      </ol>
      <Button
        disabled={recovery.isPending}
        className="min-h-14 w-full justify-between px-6 text-base"
        onClick={() => recovery.mutate(returnTo)}
      >
        {recovery.isPending ? 'Đang chuyển hướng…' : 'Tiếp tục với Keycloak'}
        <ArrowRight aria-hidden />
      </Button>
      {recovery.isError && <Failure error={recovery.error} />}
      <Link
        to={returnTo === '/' ? '/login' : returnTo}
        className="mt-4 block py-3 text-center text-sm font-semibold text-primary hover:underline"
      >
        Quay lại đăng nhập
      </Link>
    </IdentityLayout>
  );
}
