import { z } from 'zod';

const settings = z.object({
  issuer: z.url(),
  callback: z.url(),
  webOrigin: z.url(),
  clientId: z.string().trim().min(1),
  eventClientSecret: z.string().min(24),
  clientSecret: z.string().min(24),
  sealingKey: z.string().regex(/^[0-9a-f]{64}$/i),
  sessionSeconds: z.coerce.number().int().min(60).max(1800),
  localHttp: z.enum(['true', 'false']).transform((value) => value === 'true'),
});

export type AuthSettings = z.infer<typeof settings>;

function allowedUrl(url: URL, localHttp: boolean): boolean {
  return (
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    (url.protocol === 'https:' ||
      (localHttp &&
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  );
}

export function readAuthSettings(env: NodeJS.ProcessEnv, origins: string[]): AuthSettings | null {
  if (env['AUTH_ENABLED'] === undefined || env['AUTH_ENABLED'] === 'false') return null;
  if (env['AUTH_ENABLED'] !== 'true') throw new Error('Invalid API configuration: AUTH_ENABLED');
  const result = settings.safeParse({
    issuer: env['AUTH_ISSUER'],
    callback: env['AUTH_CALLBACK_URL'],
    webOrigin: env['AUTH_WEB_ORIGIN'],
    clientId: env['AUTH_CLIENT_ID'] ?? 'elearn-bff',
    eventClientSecret: env['AUTH_EVENT_CLIENT_SECRET'],
    clientSecret: env['AUTH_CLIENT_SECRET'],
    sealingKey: env['AUTH_SEALING_KEY'],
    sessionSeconds: env['AUTH_SESSION_SECONDS'] ?? 900,
    localHttp: env['AUTH_LOCAL_HTTP'] ?? 'false',
  });
  if (!result.success) {
    throw new Error(
      'Invalid API configuration: auth.' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', auth.'),
    );
  }
  if (result.data.clientSecret === result.data.eventClientSecret)
    throw new Error('Invalid API configuration: separate auth client secrets required');
  validateEndpoints(result.data, origins, env['NODE_ENV']);
  return result.data;
}

function validateEndpoints(value: AuthSettings, origins: string[], mode: string | undefined): void {
  const issuer = new URL(value.issuer);
  const callback = new URL(value.callback);
  const web = new URL(value.webOrigin);
  const localMode = ['development', 'test'].includes(String(mode));
  if (
    (value.localHttp && !localMode) ||
    !/\/realms\/[^/]+$/u.test(issuer.pathname) ||
    ![issuer, callback, web].every((url) => allowedUrl(url, value.localHttp)) ||
    (value.localHttp && callback.protocol !== 'http:') ||
    callback.pathname !== '/api/v1/auth/callback' ||
    !origins.includes(web.origin) ||
    value.webOrigin !== web.origin
  ) {
    throw new Error('Invalid API configuration: auth URLs or origin policy');
  }
}
