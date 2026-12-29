import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import type { ReactElement } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { request } from '../../shared/api.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure, Loading } from '../../shared/ui/Feedback.tsx';
import { Field } from './Fields.tsx';

const states = {
  CREATED: 'Đã tạo',
  UPLOADING: 'Đang tải lên',
  UPLOADED: 'Đã tải lên, chờ xử lý',
  QUEUED: 'Đang xếp hàng',
  PROCESSING: 'Đang xử lý',
  COMPLETED: 'Đã xử lý xong',
  CANCELLED: 'Đã hủy',
  UPLOAD_FAILED: 'Tải lên thất bại',
  PROCESSING_FAILED: 'Xử lý thất bại',
  RETRYING: 'Đang thử lại',
  DEAD_LETTER: 'Cần hỗ trợ vận hành',
};
const filter = z.object({ videoId: z.uuid('Mã video phải là UUID.') });
const status = filter.extend({
  state: z
    .enum(Object.keys(states))
    .refine((value): value is keyof typeof states => Object.hasOwn(states, value)),
  confirmedBytes: z.int().nonnegative(),
  updatedAt: z.iso.datetime({ offset: true }),
});
function Result({ id }: { id: string }): ReactElement {
  const query = useQuery({
    queryKey: ['status', id],
    queryFn: ({ signal }) =>
      request(
        '/videos/' + id + '/status',
        status.refine((value) => value.videoId === id),
        { signal },
      ),
    refetchInterval: ({ state }) =>
      state.status === 'success' &&
      state.data &&
      ['CREATED', 'UPLOADING', 'UPLOADED', 'QUEUED', 'PROCESSING', 'RETRYING'].includes(
        state.data.state,
      )
        ? 5000
        : false,
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <Failure error={query.error} retry={() => void query.refetch()} />;
  return (
    <section className="panel mt-6" aria-live="polite">
      <h2 className="text-xl font-semibold">{states[query.data.state]}</h2>
      <p className="my-3">Đã xác nhận {query.data.confirmedBytes.toLocaleString('vi-VN')} byte</p>
      <p>Cập nhật lúc {new Date(query.data.updatedAt).toLocaleString('vi-VN')}</p>
      <Button
        variant="outline"
        className="mt-5"
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        Làm mới
      </Button>
    </section>
  );
}

export default function Status(): ReactElement {
  const [params, setParams] = useSearchParams();
  const id = filter.safeParse({ videoId: params.get('videoId') }).data?.videoId;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(filter), values: { videoId: id ?? '' } });
  return (
    <>
      <h1>Trạng thái xử lý</h1>
      <form className="panel mt-8 grid gap-5" onSubmit={handleSubmit((data) => setParams(data))}>
        <Field title="Mã video" error={errors.videoId?.message}>
          <input {...register('videoId')} />
        </Field>
        <Button type="submit">Tra cứu</Button>
      </form>
      {id ? (
        <Result id={id} />
      ) : (
        <p className="mt-6 text-muted-foreground">Nhập mã video để xem trạng thái xử lý.</p>
      )}
    </>
  );
}
