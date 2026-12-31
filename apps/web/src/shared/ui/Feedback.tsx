import { UserError } from '../error.ts';
import { LoaderCircle } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button } from './Button.tsx';

export function Loading(): ReactElement {
  return (
    <div role="status" className="flex min-h-48 items-center justify-center gap-3">
      <LoaderCircle aria-hidden className="motion-safe:animate-spin text-primary" />
      Đang tải…
    </div>
  );
}

export function Failure({ error, retry }: { error: unknown; retry?: () => void }): ReactElement {
  return (
    <div
      role="alert"
      className="my-4 grid justify-items-start gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-900"
    >
      {error instanceof UserError
        ? error.message
        : 'Không thể hiển thị nội dung. Vui lòng thử lại.'}
      {retry && (
        <Button variant="outline" onClick={retry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}
