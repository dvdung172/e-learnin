import { z } from 'zod';

export const profile = {
  version: 'hls-r1-v1',
  maxBytes: 32 * 1024 * 1024,
  partBytes: 8 * 1024 * 1024,
  maxSeconds: 60,
  segmentSeconds: 4,
  heartbeatMs: 15000,
  stallMs: 120000,
  deadlineSeconds: 600,
  grantSeconds: 120,
  levels: [
    { height: 360, rate: 800, max: 960 },
    { height: 480, rate: 1400, max: 1680 },
    { height: 720, rate: 2800, max: 3360 },
  ],
} as const;
export const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const bytes = z.int().positive().max(profile.maxBytes);
export const uploadBody = z.strictObject({
  lessonId: z.uuid(),
  versionId: z.uuid(),
  fileName: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[^/\\\p{Cc}]+$/u),
  contentType: z.literal('video/mp4'),
  sizeBytes: bytes,
  sha256,
});
export const signBody = z.strictObject({
  sessionId: z.uuid(),
  fileSha256: sha256,
  parts: z
    .array(z.strictObject({ partNo: z.int().positive(), sizeBytes: bytes, sha256 }))
    .min(1)
    .max(3),
});
export const completeBody = z.strictObject({
  sessionId: z.uuid(),
  partCount: z.int().positive(),
  sha256,
});
export const playBody = z.strictObject({ versionId: z.uuid(), mode: z.enum(['LEARN', 'PREVIEW']) });
export const outputPath = z
  .string()
  .regex(/^(master\.m3u8|cover\.jpg|v(360|480|720)p\/(index\.m3u8|seg_\d{6}\.ts))$/);
export const mediaReport = z.strictObject({
  version: z.literal(1),
  profileVersion: z.literal(profile.version),
  jobId: z.uuid(),
  videoId: z.uuid(),
  generation: z.int().positive(),
  attemptNo: z.int().positive(),
  imageDigest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  sourceDigest: sha256,
  width: z.int().positive().max(3840),
  height: z.int().min(360).max(2160),
  audio: z.boolean(),
  durationMs: z
    .int()
    .positive()
    .max(profile.maxSeconds * 1000),
  encodeMs: z.int().nonnegative(),
  files: z
    .array(z.strictObject({ path: outputPath, size: bytes, digest: sha256 }))
    .min(4)
    .max(64),
});
export type Report = z.infer<typeof mediaReport>;
export const phase = z.enum(['DOWNLOAD', 'SCAN', 'PROBE', 'ENCODE', 'UPLOAD', 'VERIFY']);
export const heartbeat = z.strictObject({
  generation: z.int().positive(),
  seq: z.int().positive(),
  phase,
  processedBytes: z.int().nonnegative(),
  encodedMs: z.int().nonnegative(),
});
export const credentials = z.strictObject({
  generation: z.int().positive(),
  operation: z.literal('WRITE_OUTPUT'),
  objects: z
    .array(z.union([outputPath, z.literal('result.json')]))
    .min(1)
    .max(65),
});
export const finish = z.strictObject({ generation: z.int().positive(), reportDigest: sha256 });
export const claimBody = z.strictObject({
  commandId: z.uuid(),
  generation: z.int().positive(),
  videoId: z.uuid(),
  profileVersion: z.literal(profile.version),
});
export const sourceGrant = z.object({
  url: z.url(),
  sizeBytes: bytes,
  digest: sha256,
  imageDigest: z.string(),
});
export function prefix(
  command: { videoId: string; jobId: string; profileVersion: string },
  attempt: number,
): string {
  return [command.videoId, command.profileVersion, command.jobId, attempt].join('/') + '/';
}
export function ladder(
  width: number,
  height: number,
): { height: number; width: number; rate: number; max: number }[] {
  return profile.levels
    .filter((level) => level.height <= height)
    .map((level) => ({
      ...level,
      width: Math.min(width - (width % 2), 2 * Math.round((width * level.height) / height / 2)),
    }));
}
