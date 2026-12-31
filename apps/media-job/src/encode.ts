import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ladder, profile } from '@elearn/contracts';
import type { phase } from '@elearn/contracts';

export type Progress = { phase: z.infer<typeof phase>; processedBytes: number; encodedMs: number };
type Task = { onEncoding?: () => void; cwd: string; signal: AbortSignal; progress: Progress };

function run(task: Task, tool: 'ffmpeg' | 'ffprobe', args: string[]): Promise<string> {
  task.signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(
      tool,
      ['-v', 'error', '-max_alloc', '134217728', '-protocol_whitelist', 'file,crypto', ...args],
      {
        cwd: task.cwd,
        env: { PATH: process.env['PATH'] },
        detached: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    if (args.includes('-var_stream_map')) child.once('spawn', () => task.onEncoding?.());
    let output = '';
    let last = Date.now();
    const kill = () => {
      if (child.pid)
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) reject(error);
        }
    };
    task.signal.addEventListener('abort', kill, { once: true });
    const timer = setInterval(() => {
      if (Date.now() - last > profile.stallMs) kill();
    }, 1000);
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (output.length > 1024 * 1024) kill();
      const time = Number([...output.matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1] ?? 0) / 1000;
      if (time > task.progress.encodedMs) {
        task.progress.encodedMs = Math.floor(time);
        last = Date.now();
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      clearInterval(timer);
      task.signal.removeEventListener('abort', kill);
      if (code !== 0 || task.signal.aborted) reject(new Error('Media process failed'));
      else resolve(output);
    });
  });
}

const stream = z.object({
  codec_type: z.string(),
  codec_name: z.string(),
  width: z.int().optional(),
  height: z.int().optional(),
  sample_aspect_ratio: z.string().optional(),
  channels: z.int().optional(),
  duration: z.coerce.number().optional(),
  avg_frame_rate: z.string(),
  time_base: z.string(),
  color_transfer: z.string().optional(),
  disposition: z.object({ attached_pic: z.number() }),
  side_data_list: z.array(z.object({ rotation: z.number().optional() })).optional(),
});
const probe = z.object({
  streams: z.array(stream).min(1).max(2),
  format: z.object({
    format_name: z.string(),
    duration: z.coerce.number().positive().max(profile.maxSeconds),
  }),
});
type Track = z.infer<typeof stream>;
function dimensions(video: Track) {
  const height = z.int().min(360).max(2160).parse(video.height);
  const width = z.int().min(height).max(3840).parse(video.width);
  if (
    (video.sample_aspect_ratio ?? '1:1') !== '1:1' ||
    ['smpte2084', 'arib-std-b67'].includes(video.color_transfer ?? '')
  )
    throw new Error('Unsupported display');
  return { width, height };
}
function validateTracks(streams: Track[], audio: Track | undefined) {
  if (
    streams.length !== (audio ? 2 : 1) ||
    (audio && (audio.codec_name !== 'aac' || !audio.channels || audio.channels > 2))
  )
    throw new Error('Unsupported tracks');
}
function timing(video: Track, streams: Track[], duration: number) {
  const [n, d] = video.avg_frame_rate.split('/').map(Number);
  if (!n || !d || n / d > 60 || n / d < 1 || !/^1\/[1-9]\d*$/.test(video.time_base))
    throw new Error('Invalid timing');
  if (streams.some((item) => !item.duration || Math.abs(item.duration - duration) > 0.5))
    throw new Error('Invalid duration');
}
function inspect(text: string) {
  const { streams, format } = probe.parse(JSON.parse(text));
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  if (
    !format.format_name.split(',').includes('mp4') ||
    video?.codec_name !== 'h264' ||
    video.disposition.attached_pic ||
    video.side_data_list?.some((side) => side.rotation)
  )
    throw new Error('Unsupported source');
  const { width, height } = dimensions(video);
  validateTracks(streams, audio);
  timing(video, streams, format.duration);
  return { width, height, audio: Boolean(audio), durationMs: Math.round(format.duration * 1000) };
}

function videoArgs(i: number, level: ReturnType<typeof ladder>[number]) {
  const v = ':v:' + i;
  return [
    '-map',
    '0:v:0',
    '-filter' + v,
    'scale=' + level.width + ':' + level.height + ',setsar=1,fps=30',
    '-c' + v,
    'libx264',
    '-threads' + v,
    '1',
    '-preset' + v,
    'veryfast',
    '-profile' + v,
    'main',
    '-pix_fmt' + v,
    'yuv420p',
    '-g' + v,
    '120',
    '-sc_threshold' + v,
    '0',
    '-flags' + v,
    '+cgop',
    '-b' + v,
    level.rate + 'k',
    '-maxrate' + v,
    level.max + 'k',
    '-bufsize' + v,
    level.max * 2 + 'k',
  ];
}
function argumentsFor(media: ReturnType<typeof inspect>) {
  const args = [
    '-nostdin',
    '-xerror',
    '-threads',
    '2',
    '-filter_threads',
    '1',
    '-i',
    'source.mp4',
    '-map_metadata',
    '-1',
    '-progress',
    'pipe:1',
  ];
  const map: string[] = [];
  for (const [i, level] of ladder(media.width, media.height).entries()) {
    args.push(...videoArgs(i, level));
    if (media.audio)
      args.push(
        '-map',
        '0:a:0',
        '-c:a:' + i,
        'aac',
        '-ac:a:' + i,
        '2',
        '-ar:a:' + i,
        '48000',
        '-b:a:' + i,
        '96k',
      );
    map.push('v:' + i + (media.audio ? ',a:' + i : '') + ',name:' + level.height + 'p');
  }
  return outputArgs(args, map);
}
function outputArgs(args: string[], map: string[]) {
  return [
    ...args,
    '-f',
    'hls',
    '-hls_time',
    String(profile.segmentSeconds),
    '-hls_playlist_type',
    'vod',
    '-hls_flags',
    'independent_segments',
    '-var_stream_map',
    map.join(' '),
    '-master_pl_name',
    'master.m3u8',
    '-hls_segment_filename',
    'v%v/seg_%06d.ts',
    'v%v/index.m3u8',
  ];
}

async function validate(task: Task, dir: string) {
  const files = (await readdir(join(task.cwd, dir)))
    .filter((name) => /^seg_\d{6}\.ts$/.test(name))
    .sort();
  if (!files.length) throw new Error('No segments');
  let previous = -Infinity;
  for (const name of files) {
    const packet = await run(task, 'ffprobe', [
      '-select_streams',
      'v:0',
      '-read_intervals',
      '%+#1',
      '-show_entries',
      'packet=flags,pts_time',
      '-of',
      'json',
      dir + '/' + name,
    ]);
    const first = z
      .object({
        packets: z.array(
          z.object({ flags: z.string().startsWith('K'), pts_time: z.coerce.number() }),
        ),
      })
      .parse(JSON.parse(packet)).packets[0];
    if (!first || first.pts_time <= previous) throw new Error('Invalid keyframe');
    previous = first.pts_time;
  }
  await run(task, 'ffmpeg', [
    '-nostdin',
    '-xerror',
    '-threads',
    '1',
    '-i',
    dir + '/index.m3u8',
    '-f',
    'null',
    '-',
  ]);
  return files.map((name) => dir + '/' + name);
}

export async function encode(task: Task): Promise<{
  width: number;
  height: number;
  audio: boolean;
  durationMs: number;
  paths: string[];
  encodeMs: number;
}> {
  task.progress.phase = 'PROBE';
  const media = inspect(
    await run(task, 'ffprobe', [
      '-f',
      'mov',
      '-show_streams',
      '-show_format',
      '-of',
      'json',
      'source.mp4',
    ]),
  );
  const dirs = ladder(media.width, media.height).map((level) => 'v' + level.height + 'p');
  for (const dir of dirs) await mkdir(join(task.cwd, dir));
  task.progress.phase = 'ENCODE';
  const start = Date.now();
  await run(task, 'ffmpeg', argumentsFor(media));
  const encodeMs = Date.now() - start;
  await run(task, 'ffmpeg', [
    '-nostdin',
    '-xerror',
    '-threads',
    '1',
    '-i',
    'source.mp4',
    '-frames:v',
    '1',
    '-vf',
    'scale=320:-2',
    'cover.jpg',
  ]);
  await run(task, 'ffmpeg', ['-nostdin', '-xerror', '-i', 'cover.jpg', '-f', 'null', '-']);
  const paths: string[] = [];
  for (const dir of dirs) paths.push(...(await validate(task, dir)));
  paths.push('cover.jpg', ...dirs.map((dir) => dir + '/index.m3u8'), 'master.m3u8');
  return { ...media, paths, encodeMs };
}
