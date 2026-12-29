import { digest } from '@elearn/video';
import type { Storage } from '@elearn/video';
import { ladder, mediaReport, prefix, profile } from '@elearn/contracts';
import type { Report } from '@elearn/contracts';
import { z } from 'zod';

export interface Attempt {
  jobId: string;
  videoId: string;
  generation: number;
  attemptNo: number;
  profileVersion: string;
  sourceDigest: string;
  imageDigest: string;
  correlationId: string;
}
type File = Report['files'][number];

function variants(report: Report, master: string): string[] {
  const expected = ladder(report.width, report.height);
  const lines = master
    .trim()
    .split('\n')
    .filter((line) => line && !/^#EXT-X-VERSION:\d+$/.test(line));
  if (lines.shift() !== '#EXTM3U' || lines.length !== expected.length * 2)
    throw new Error('Invalid master');
  return expected.map(({ height, width }, i) => {
    const directory = 'v' + height + 'p/';
    const descriptor = lines[2 * i];
    if (
      !descriptor?.startsWith('#EXT-X-STREAM-INF:') ||
      !descriptor.includes('CODECS=') ||
      !descriptor.includes('RESOLUTION=' + width + 'x' + height) ||
      lines[2 * i + 1] !== directory + 'index.m3u8'
    )
      throw new Error('Variant mismatch');
    return directory;
  });
}

function vod(text: string) {
  if (
    !text.startsWith('#EXTM3U\n') ||
    !text.includes('#EXT-X-PLAYLIST-TYPE:VOD') ||
    !text.includes('#EXT-X-INDEPENDENT-SEGMENTS') ||
    !text.trimEnd().endsWith('#EXT-X-ENDLIST')
  )
    throw new Error('Incomplete VOD');
}
function segmentTime(line: string, next: string | undefined) {
  const time = Number(line.slice(8, -1));
  if (time <= 0 || time > profile.segmentSeconds + 0.2 || !next?.startsWith('seg_'))
    throw new Error('Invalid segment time');
  return time;
}
function playlist(text: string, durationMs: number): string[] {
  vod(text);
  const lines = text.trim().split('\n');
  const segments: string[] = [];
  let duration = 0;
  for (const [i, line] of lines.entries()) {
    if (
      /^#(EXTM3U|EXT-X-VERSION:\d+|EXT-X-TARGETDURATION:\d+|EXT-X-MEDIA-SEQUENCE:0|EXT-X-PLAYLIST-TYPE:VOD|EXT-X-INDEPENDENT-SEGMENTS|EXT-X-ENDLIST)$/.test(
        line,
      )
    )
      continue;
    if (/^#EXTINF:[0-9]+(\.[0-9]+)?,$/.test(line)) {
      duration += segmentTime(line, lines[i + 1]);

      continue;
    }
    if (
      line !== 'seg_' + String(segments.length).padStart(6, '0') + '.ts' ||
      !lines[i - 1]?.startsWith('#EXTINF:')
    )
      throw new Error('Unsafe HLS path');
    segments.push(line);
  }
  if (!segments.length || Math.abs(duration * 1000 - durationMs) > 500)
    throw new Error('Duration mismatch');
  return segments;
}

function checkIdentity(report: Report, expected: Attempt): void {
  if (
    report.jobId !== expected.jobId ||
    report.videoId !== expected.videoId ||
    report.generation !== expected.generation ||
    report.attemptNo !== expected.attemptNo ||
    report.sourceDigest !== expected.sourceDigest ||
    report.imageDigest !== expected.imageDigest ||
    report.profileVersion !== expected.profileVersion
  )
    throw new Error('Invalid report identity');
}

async function manifestPaths(
  report: Report,
  master: Buffer,
  load: (path: string) => Promise<Buffer>,
) {
  const expected = ['master.m3u8', 'cover.jpg'];
  let timing: string | undefined;
  for (const dir of variants(report, master.toString())) {
    const text = (await load(dir + 'index.m3u8')).toString();
    const times = text.match(/^#EXTINF:.*$/gm)?.join();
    if (timing && times !== timing) throw new Error('Unaligned variants');
    timing = times;
    expected.push(
      dir + 'index.m3u8',
      ...playlist(text, report.durationMs).map((name) => dir + name),
    );
  }
  return expected;
}
async function inventory(store: Storage, report: Report, root: string) {
  const files = new Map(report.files.map((file) => [file.path, file]));
  const keys = await store.list('staging/' + root);
  if (files.size !== report.files.length || keys.length !== files.size + 1)
    throw new Error('Invalid inventory');
  const load = async (path: string) => {
    const item = files.get(path);
    if (!item) throw new Error('Missing asset');
    const bytes = await store.read('staging/' + root + path, item.size);
    if (bytes.length !== item.size || digest(bytes) !== item.digest)
      throw new Error('Asset digest mismatch');
    return bytes;
  };
  const master = await load('master.m3u8');
  const cover = await load('cover.jpg');
  if (cover.readUInt16BE() !== 0xffd8 || cover.readUInt16BE(cover.length - 2) !== 0xffd9)
    throw new Error('Invalid thumbnail');
  const expected = await manifestPaths(report, master, load);
  if (files.size !== expected.length || expected.some((path) => !files.has(path)))
    throw new Error('Incomplete inventory');
  return load;
}

export function asset(file: File): { kind: string; height: number } {
  if (file.path === 'master.m3u8') return { kind: 'MASTER', height: 0 };
  if (file.path === 'cover.jpg') return { kind: 'THUMBNAIL', height: 0 };
  const height = z.coerce.number().int().parse(file.path.slice(1, 4));
  return { kind: 'VARIANT', height };
}

export async function verify(store: Storage, attempt: Attempt, hash: string): Promise<Report> {
  const root = prefix(attempt, attempt.attemptNo);
  const bytes = await store.read('staging/' + root + 'result.json', 65536);
  if (digest(bytes) !== hash) throw new Error('Report digest mismatch');
  const report = mediaReport.parse(JSON.parse(bytes.toString()));
  checkIdentity(report, attempt);
  const load = await inventory(store, report, root);
  for (const file of report.files) {
    const data = await load(file.path);
    if (file.path.endsWith('.ts') && (data[0] !== 0x47 || data.length % 188 !== 0))
      throw new Error('Invalid transport stream');
    await store.writeOnce('media/' + root + file.path, data);
  }
  await store.writeOnce('reports/' + report.jobId + '/' + report.attemptNo + '/result.json', bytes);
  return report;
}
