import { ArrowRight, CircleCheck, MailCheck, UserRoundPlus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import { IdentityLayout } from './Login.tsx';
import { register } from './session.ts';
import type { Profile } from './session.ts';

function RegistrationSteps(): ReactElement {
  return (
    <ol className="my-8 grid gap-6">
      <li className="flex gap-4">
        <UserRoundPlus className="shrink-0 text-primary" aria-hidden />
        <div>
          <strong>Điền thông tin</strong>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Nhập họ tên và email trên trang Keycloak.
          </p>
        </div>
      </li>
      <li className="flex gap-4">
        <MailCheck className="shrink-0 text-primary" aria-hidden />
        <div>
          <strong>Xác minh email</strong>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Mở liên kết trong cùng trình duyệt rồi tạo mật khẩu. Nếu chưa nhận được thư hoặc liên
            kết đã hết hạn, hãy đợi 30 giây từ lần gửi gần nhất rồi chọn gửi lại trên trang xác minh
            của Keycloak.
          </p>
        </div>
      </li>
    </ol>
  );
}

export function Register({ expired = false }: { expired?: boolean }): ReactElement {
  const registration = useAction(register);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <IdentityLayout>
      <h1 ref={title} tabIndex={-1} className="focus:outline-none">
        Tạo tài khoản học viên
      </h1>
      {expired && (
        <p role="alert" className="mt-5 rounded-xl bg-secondary p-4 text-sm leading-6">
          Chưa có phiên đăng nhập. Nếu đã xác minh email, hãy đăng nhập để tiếp tục.
        </p>
      )}
      <RegistrationSteps />
      <Button
        disabled={registration.isPending}
        className="min-h-14 w-full justify-between px-6 text-base"
        onClick={() => registration.mutate()}
      >
        {registration.isPending ? 'Đang chuyển hướng…' : 'Tiếp tục đăng ký'}
        <ArrowRight aria-hidden />
      </Button>
      {registration.isError && <Failure error={registration.error} />}
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link to="/login" className="inline-block py-3 font-semibold text-primary hover:underline">
          Đăng nhập
        </Link>
      </p>
    </IdentityLayout>
  );
}

export function RegistrationComplete({ user }: { user: Profile }): ReactElement {
  return (
    <IdentityLayout>
      <CircleCheck aria-hidden className="mb-6 size-12 text-primary" />
      <h1>Tài khoản đã sẵn sàng</h1>
      <p className="mt-4 leading-7 text-muted-foreground">
        Bạn đã xác minh địa chỉ email <strong>{user.email}</strong>.
      </p>
      <Link
        to="/"
        replace
        className="mt-8 flex min-h-14 items-center justify-between rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-indigo-800"
      >
        Về tổng quan
        <ArrowRight aria-hidden />
      </Link>
    </IdentityLayout>
  );
}
