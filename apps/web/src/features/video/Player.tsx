import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type Hls from 'hls.js';
import { request } from '../../shared/api.ts';
import { UserError } from '../../shared/error.ts';
import { Button } from '../../shared/ui/Button.tsx';
import { Failure } from '../../shared/ui/Feedback.tsx';
import { useAction } from '../../shared/useAction.ts';
import type { Role } from '../identity/session.ts';
import { lesson } from './upload.ts';
import { Field } from './Fields.tsx';

const input = z.object({ ...lesson, mode: z.enum(['LEARN', 'PREVIEW']) });
const playback = z.object({
  videoId: z.uuid(),
  manifestUrl: z
    .string()
    .transform((value) => URL.parse(value, location.origin))
    .refine(
      (url): url is URL =>
        url !== null &&
        url.origin === location.origin &&
        url.pathname.startsWith('/media/') &&
        url.pathname.endsWith('.m3u8') &&
        !url.username &&
        !url.password,
    ),
  expiresAt: z.iso.datetime({ offset: true }),
});

function Video({ source }: { source: string }): ReactElement {
  const element = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = element.current;
    if (!video || failed) return;
    let disposed = false;
    let stream: Hls | undefined;
    const fail = () => {
      if (!disposed) setFailed(true);
    };
    video.addEventListener('error', fail);
    if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = source;
    else
      void import('hls.js')
        .then(({ default: Engine }) => {
          if (disposed) return;
          if (!Engine.isSupported()) return fail();
          stream = new Engine();
          stream.on(Engine.Events.ERROR, (_, data) => {
            if (data.fatal) fail();
          });
          stream.attachMedia(video);
          stream.loadSource(source);
        })
        .catch(fail);
    return () => {
      disposed = true;
      video.removeEventListener('error', fail);
      stream?.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [source, failed]);
  if (failed)
    return <Failure error={new UserError('Không thể phát video. Hãy mở lại bài giảng.')} />;
  return (
    <video
      aria-label="Video bài giảng"
      ref={element}
      className="mt-6 aspect-video w-full rounded-xl bg-black"
      controls
      playsInline
    />
  );
}

export default function Player({ roles }: { roles: Role[] }): ReactElement {
  const [source, setSource] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(input) });
  const open = useAction(async ({ lessonId, versionId, mode }: z.infer<typeof input>, signal) => {
    setSource('');
    const result = await request('/lessons/' + lessonId + '/playback', playback, {
      signal,
      body: { versionId, mode },
      idempotencyKey: crypto.randomUUID(),
    });
    if (!signal.aborted) setSource(result.manifestUrl.href);
  });
  return (
    <>
      <h1>Trình phát video</h1>
      <form className="panel mt-8 grid gap-5" onSubmit={handleSubmit((data) => open.mutate(data))}>
        <Field title="Mã bài học" error={errors.lessonId?.message}>
          <input {...register('lessonId')} />
        </Field>
        <Field title="Mã bản nội dung" error={errors.versionId?.message}>
          <input {...register('versionId')} />
        </Field>
        <Field title="Chế độ" error={errors.mode?.message}>
          <select {...register('mode')}>
            {roles.includes('STUDENT') && <option value="LEARN">Học bài</option>}
            {(roles.includes('INSTRUCTOR') || roles.includes('REVIEWER')) && (
              <option value="PREVIEW">Xem thử</option>
            )}
          </select>
        </Field>
        <Button type="submit" disabled={open.isPending}>
          {open.isPending ? 'Đang mở…' : 'Mở video'}
        </Button>
      </form>
      {open.isError && <Failure error={open.error} />}
      {source && <Video key={source} source={source} />}
    </>
  );
}
