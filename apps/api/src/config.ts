import { createPrivateKey } from 'node:crypto';
import { storageConfig } from '@elearn/video';
import { z } from 'zod';
import { readAuthSettings } from './identity/auth/settings.ts';
import type { AuthSettings } from './identity/auth/settings.ts';

const origin = z.url().refine((value) => {
  const url = URL.parse(value);
  return (
    url !== null && (url.protocol === 'http:' || url.protocol === 'https:') && value === url.origin
  );
});
const schema = z.object({
  host: z.string().trim().min(1),
  port: z.coerce.number().int().min(1).max(65_535),
  origins: z.array(origin).min(1),
  rateLimit: z.coerce.number().int().min(1).max(10_000),
  docs: z.enum(['true', 'false']).transform((value) => value === 'true'),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
  database: z.object({
    host: z.string().trim().min(1),
    port: z.coerce.number().int().min(1).max(65_535),
    database: z.string().trim().min(1),
    user: z.string().trim().min(1),
    password: z.string().min(1),
  }),
});

function videoSettings(env: NodeJS.ProcessEnv) {
  if (!env['VIDEO_ENABLED'] || env['VIDEO_ENABLED'] === 'false') return null;
  if (env['VIDEO_ENABLED'] !== 'true' || env['AUTH_ENABLED'] !== 'true')
    throw new Error('Invalid video settings');
  const signer = createPrivateKey(Buffer.from(env['MEDIA_PRIVATE_KEY_BASE64'] ?? '', 'base64'));
  if (signer.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw new Error('Invalid playback signing key');
  return { signer, storage: storageConfig(env) };
}
export type ApiConfig = z.infer<typeof schema> & {
  video: ReturnType<typeof videoSettings>;
  auth: AuthSettings | null;
};

export const apiConfigToken = Symbol('api-config');

function readDatabaseEnv(
  env: NodeJS.ProcessEnv,
): Record<keyof ApiConfig['database'], string | undefined> {
  return {
    host: env['API_DB_HOST'] ?? '127.0.0.1',
    port: env['API_DB_PORT'] ?? env['LOCAL_POSTGRES_PORT'] ?? '5432',
    database: env['API_DB_NAME'] ?? 'elearn',
    user: env['API_DB_USER'] ?? 'elearn_app',
    password: env['API_DB_PASSWORD'] ?? env['LOCAL_APP_DB_PASSWORD'],
  };
}

export function readApiConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const result = schema.safeParse({
    host: env['API_HOST'] ?? '127.0.0.1',
    port: env['API_PORT'] ?? '3000',
    origins: (env['API_CORS_ORIGINS'] ?? 'http://localhost:5173')
      .split(',')
      .map((item) => item.trim()),
    rateLimit: env['API_RATE_LIMIT'] ?? '120',
    docs: env['API_DOCS_ENABLED'] ?? (env['NODE_ENV'] === 'production' ? 'false' : 'true'),
    logLevel: env['API_LOG_LEVEL'] ?? 'info',
    database: readDatabaseEnv(env),
  });
  if (result.success)
    return {
      ...result.data,
      video: videoSettings(env),
      auth: readAuthSettings(env, result.data.origins),
    };
  const fields = result.error.issues.map(({ path }) => path.join('.')).join(', ');
  throw new Error('Invalid API configuration: ' + fields);
}
