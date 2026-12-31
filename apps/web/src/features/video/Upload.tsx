import { useState } from 'react';
import type { ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import { Field } from './Fields.tsx';
import { upload, uploadSchema } from './upload.ts';

export default function Upload(): ReactElement {
  const navigate = useNavigate();
  const [percent, setPercent] = useState<number | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(uploadSchema) });
  const transfer = useAction(async (input: z.output<typeof uploadSchema>, signal) => {
    setPercent(null);
    const id = await upload(input, signal, (sent) =>
      setPercent(Math.floor((sent / input.file.size) * 100)),
    );
    if (!signal.aborted) await navigate('/status?videoId=' + id);
  });
  return (
    <>
      <h1>Tải video lên</h1>
      <p className="mt-3 text-muted-foreground">Chọn tệp MP4 cho bài học trong bản nháp.</p>
      <form className="panel mt-8" onSubmit={handleSubmit((data) => transfer.mutate(data))}>
        <fieldset disabled={transfer.isPending} className="grid min-w-0 gap-5">
          <Field title="Mã bài học" error={errors.lessonId?.message}>
            <input {...register('lessonId')} />
          </Field>
          <Field title="Mã bản nội dung" error={errors.versionId?.message}>
            <input {...register('versionId')} />
          </Field>
          <Field title="ETag của bản nháp" error={errors.version?.message}>
            <input {...register('version')} placeholder='"7"' />
          </Field>
          <Field title="Tệp video" error={errors.file?.message}>
            <input type="file" accept="video/mp4" {...register('file')} />
          </Field>
          <Button type="submit">Tải video lên</Button>
        </fieldset>
        {transfer.isPending && (
          <p role="status" className="mt-5">
            {percent === null
              ? 'Đang kiểm tra tệp…'
              : percent === 100
                ? 'Đã truyền đủ dữ liệu. Đang chờ xác nhận…'
                : 'Đã truyền ' + percent + '%'}
          </p>
        )}
        {transfer.isError && <Failure error={transfer.error} />}
      </form>
    </>
  );
}
