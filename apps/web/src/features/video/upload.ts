import { z } from 'zod';
import { request } from '../../shared/api.ts';
import { UserError } from '../../shared/error.ts';

export const lesson = {
  lessonId: z.uuid('Mã bài học phải là UUID.'),
  versionId: z.uuid('Mã bản nội dung phải là UUID.'),
};
export const uploadSchema = z.object({
  ...lesson,
  version: z.string().regex(/^"[^"\s]+"$/, 'Nhập ETag trong dấu ngoặc kép.'),
  file: z
    .custom<FileList>((value) => value instanceof FileList, 'Hãy chọn tệp.')
    .transform((value) => value.item(0))
    .pipe(
      z
        .file({ error: 'Hãy chọn tệp MP4.' })
        .min(1, 'Tệp trống.')
        .mime('video/mp4', 'Hãy chọn tệp MP4.'),
    ),
});
type Upload = z.output<typeof uploadSchema>;
const session = z.object({
  videoId: z.uuid(),
  sessionId: z.uuid(),
  partBytes: z.int().positive(),
  partCount: z.int().positive(),
  expiresAt: z.iso.datetime({ offset: true }),
  lockVersion: z.int(),
});
type Session = z.infer<typeof session>;
const signed = z.object({
  parts: z.tuple([
    z.object({
      partNo: z.int(),
      url: z.url(),
      headers: z.record(z.string(), z.string()),
      expiresAt: z.iso.datetime({ offset: true }),
    }),
  ]),
});
const completed = z.object({ videoId: z.uuid(), state: z.string(), statusUrl: z.string() });

function digest(file: Blob, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./digest.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(new UserError('Không thể kiểm tra tệp. Hãy chọn lại tệp.'));
    signal.onabort = () => reject(new DOMException('Cancelled', 'AbortError'));
    worker.onerror = fail;
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      const hash = z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .safeParse(data);
      if (hash.success) resolve(hash.data);
      else fail();
    };
    worker.postMessage(file);
  }).finally(() => {
    signal.onabort = null;
    worker.terminate();
  });
}

interface Transfer {
  session: Session;
  file: File;
  sha256: string;
  signal: AbortSignal;
  origin: string;
}
async function sendPart(transfer: Transfer, index: number): Promise<number> {
  const { session, file, sha256, signal, origin } = transfer;
  const start = index * session.partBytes;
  const blob = file.slice(start, start + session.partBytes);
  const partNo = index + 1;
  const signature = await request('/videos/' + session.videoId + '/parts/sign', signed, {
    signal,
    body: {
      sessionId: session.sessionId,
      fileSha256: sha256,
      parts: [{ partNo, sizeBytes: blob.size, sha256: await digest(blob, signal) }],
    },
  });
  const [part] = signature.parts;
  if (
    part.partNo !== partNo ||
    new URL(part.url).origin !== origin ||
    Date.parse(part.expiresAt) <= Date.now()
  )
    throw new UserError('Chữ ký tải lên không hợp lệ hoặc đã hết hạn.');
  const response = await fetch(part.url, {
    method: 'PUT',
    credentials: 'omit',
    redirect: 'error',
    headers: part.headers,
    body: blob,
    signal,
    referrerPolicy: 'no-referrer',
  }).catch(() => {
    throw new UserError('Không thể truyền tệp tới kho lưu trữ.');
  });
  if (!response.ok || !response.headers.has('etag'))
    throw new UserError('Kho lưu trữ chưa xác nhận phần đã gửi.');
  return start + blob.size;
}

export async function upload(
  input: Upload,
  signal: AbortSignal,
  progress: (sent: number) => void,
): Promise<string> {
  const origin = z
    .url()
    .refine(
      (value) =>
        value.startsWith('https://') ||
        (import.meta.env.MODE === 'test' && /^http:\/\/127[.]0[.]0[.]1:\d+$/.test(value)),
    )
    .safeParse(import.meta.env['WEB_UPLOAD_ORIGIN']);
  if (!origin.success || origin.data === location.origin)
    throw new UserError('Chưa cấu hình kho lưu trữ R2 riêng cho môi trường này.');
  const { file, lessonId, versionId, version } = input;
  const sha256 = await digest(file, signal);
  const created = await request('/videos/upload-session', session, {
    signal,
    idempotencyKey: crypto.randomUUID(),
    version,
    body: {
      lessonId,
      versionId,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
      sha256,
    },
  });
  const { videoId, sessionId, partCount, partBytes } = created;
  if (Math.ceil(file.size / partBytes) !== partCount)
    throw new UserError('Kế hoạch chia tệp không hợp lệ.');
  progress(0);
  for (let index = 0; index < partCount; index++) {
    progress(
      await sendPart({ signal, file, session: created, sha256, origin: origin.data }, index),
    );
  }
  const result = await request('/videos/' + videoId + '/complete', completed, {
    body: { sessionId, partCount, sha256 },
    signal,
    idempotencyKey: crypto.randomUUID(),
  });
  if (result.videoId !== videoId) throw new UserError('Không thể xác nhận mã video.');
  return videoId;
}
