import { importSPKI, jwtVerify } from 'jose';

interface ObjectData {
  size: number;
  range?: { offset: number; length: number };
  body: ReadableStream<Uint8Array>;
}
interface Bindings {
  MEDIA_PUBLIC_KEY: string;
  OUTPUT: {
    get: (
      key: string,
      options?: { range: { offset: number; length?: number } },
    ) => Promise<ObjectData | null>;
  };
}
const pathPattern =
  /^\/media\/[0-9a-f-]{36}\/hls-r1-v1\/[0-9a-f-]{36}\/[1-9]\d*\/(master\.m3u8|cover\.jpg|v(360|480|720)p\/(index\.m3u8|seg_\d{6}\.ts))$/;
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
function deny(status: number): Response {
  return new Response(null, { status, headers: privateHeaders });
}

async function permitted(request: Request, env: Bindings, url: URL): Promise<boolean> {
  if (url.search || !pathPattern.test(url.pathname)) return false;
  const cookie = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((item) => item.startsWith('elearn_media='))
    ?.slice('elearn_media='.length);
  if (!cookie) return false;
  try {
    const key = await importSPKI(env.MEDIA_PUBLIC_KEY, 'ES256');
    const { payload } = await jwtVerify(cookie, key, {
      algorithms: ['ES256'],
      issuer: 'elearn-api',
      audience: 'elearn-media',
      requiredClaims: ['exp', 'iat'],
      maxTokenAge: 120,
    });
    return payload['path'] === url.pathname.split('/').slice(0, 6).join('/') + '/';
  } catch {
    return false;
  }
}
function parseRange(range: string | null) {
  if (range === null) return { offset: 0 };
  const match = range.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return null;
  const offset = Number(match[1]);
  const end = match[2] ? Number(match[2]) : undefined;
  if (
    !Number.isSafeInteger(offset) ||
    (end !== undefined && (!Number.isSafeInteger(end) || end < offset))
  )
    return null;
  const bounds = end === undefined ? { offset } : { offset, length: end - offset + 1 };
  return bounds;
}
async function respond(
  object: ObjectData,

  request: Request,
  range: string | null,
  offset: number,
) {
  const url = new URL(request.url);
  const headers = new Headers(privateHeaders);
  const type = url.pathname.endsWith('.ts')
    ? 'video/mp2t'
    : url.pathname.endsWith('.jpg')
      ? 'image/jpeg'
      : 'application/vnd.apple.mpegurl';
  headers.set('Content-Type', type);
  headers.set('Accept-Ranges', 'bytes');
  const length = object.range?.length ?? object.size;
  headers.set('Content-Length', String(length));
  if (range)
    headers.set(
      'Content-Range',
      'bytes ' + offset + '-' + (offset + length - 1) + '/' + object.size,
    );
  if (request.method === 'HEAD') await object.body.cancel();
  return new Response(request.method === 'HEAD' ? null : object.body, {
    status: range ? 206 : 200,
    headers,
  });
}
async function serve(request: Request, env: Bindings): Promise<Response> {
  if (!['HEAD', 'GET'].includes(request.method)) return deny(405);
  const url = new URL(request.url);
  if (!(await permitted(request, env, url))) return deny(403);
  const range = request.headers.get('range');
  const bounds = parseRange(range);
  if (!bounds) return deny(416);
  const object = await env.OUTPUT.get(url.pathname.slice(1), range ? { range: bounds } : undefined);
  if (!object) return deny(404);
  if (range && bounds.offset >= object.size) {
    await object.body.cancel();
    return deny(416);
  }
  return respond(object, request, range, bounds.offset);
}
export default {
  async fetch(request: Request, env: Bindings): Promise<Response> {
    try {
      return await serve(request, env);
    } catch {
      return deny(502);
    }
  },
};
