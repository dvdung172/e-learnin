import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import { displayNameMaxLength, formatRoles, updateDisplayName } from './session.ts';
import type { Profile as UserProfile } from './session.ts';

const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên hiển thị.')
    .max(displayNameMaxLength, 'Tên hiển thị không vượt quá 120 ký tự.'),
});

export function Profile({
  user,
  onUpdated,
}: {
  user: UserProfile;
  onUpdated: (displayName: string) => void;
}): ReactElement {
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: user.displayName },
  });
  const action = useAction(async (displayName: string, signal) => {
    const result = await updateDisplayName(displayName, signal);
    if (signal.aborted) return;
    onUpdated(result.displayName);
    reset({ displayName: result.displayName });
    setSaved(true);
  });
  const onSubmit = handleSubmit((data) => {
    setSaved(false);
    action.mutate(data.displayName);
  });
  return (
    <>
      <h1>Hồ sơ cá nhân</h1>
      <dl className="panel mt-8 grid gap-5">
        <div>
          <dt className="mb-1 text-sm text-muted-foreground">Email</dt>
          <dd className="font-medium break-all">{user.email}</dd>
        </div>
        <div>
          <dt className="mb-1 text-sm text-muted-foreground">Vai trò</dt>
          <dd className="font-medium">{formatRoles(user.roles)}</dd>
        </div>
      </dl>
      <form className="panel mt-6 grid gap-5" noValidate onSubmit={onSubmit}>
        <div className="grid min-w-0 gap-2">
          <label htmlFor="displayName" className="text-sm font-medium">
            Họ và tên
          </label>
          <input
            id="displayName"
            type="text"
            autoComplete="name"
            aria-invalid={errors.displayName ? 'true' : undefined}
            aria-describedby={errors.displayName ? 'displayName-error' : undefined}
            {...register('displayName', {
              onChange: () => {
                if (saved) setSaved(false);
              },
            })}
          />
          {errors.displayName && (
            <p id="displayName-error" role="alert" className="text-sm text-red-800">
              {errors.displayName.message}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={action.isPending}>
            {action.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
          {saved && (
            <p role="status" className="text-sm font-medium text-emerald-800">
              Đã cập nhật tên hiển thị.
            </p>
          )}
        </div>
        {action.isError && <Failure error={action.error} />}
      </form>
    </>
  );
}
