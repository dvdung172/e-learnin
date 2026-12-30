import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createDatabase } from '../../packages/persistence/dist/index.js';
import { startPostgres } from '../../packages/persistence/test/postgres-fixture.mjs';
import { migrateDatabase } from '../../packages/persistence/src/migrations.ts';
import { objects } from '../../packages/video/test/local.mjs';
import { digest } from '../../packages/video/dist/index.js';
import { course, worker } from '../integration/source.mjs';
import { startBroker } from '../integration/broker.mjs';
import { processingApi } from '../../apps/processing-api/dist/index.js';
import { PasswordEvents } from '../../apps/api/dist/identity/auth/password-events.js';
import { createApi } from '../../apps/api/dist/app.js';
import { readApiConfig } from '../../apps/api/dist/config.js';
import { csrfFor } from '../../apps/api/dist/identity/auth/secrets.js';
import { openApp } from '../../apps/web/test/video-browser.mjs';
import edge from '../../apps/media-edge/dist/index.js';
export const origin = 'http://127.0.0.1:25183';
export const random = () => randomBytes(32).toString('hex');

function settings(env, appConfig, store) {
  const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const media = (request) =>
    edge.fetch(request, {
      MEDIA_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }),
      OUTPUT: {
        async get(key, options) {
          const data = await store.read(key, 32 * 1024 * 1024);
          const range = options?.range;
          const bytes = range
            ? data.subarray(range.offset, range.length ? range.offset + range.length : undefined)
            : data;
          return { size: data.length, range, body: new Response(bytes).body };
        },
      },
    });
  const config = readApiConfig({
    ...env,
    VIDEO_ENABLED: 'true',
    AUTH_ENABLED: 'true',
    AUTH_LOCAL_HTTP: 'true',
    API_DB_PORT: String(appConfig.port),
    API_DB_PASSWORD: appConfig.password,
    API_LOG_LEVEL: 'silent',
    API_CORS_ORIGINS: origin,
    AUTH_WEB_ORIGIN: origin,
    AUTH_ISSUER: 'http://127.0.0.1:8080/realms/test',
    AUTH_CLIENT_SECRET: random(),
    AUTH_EVENT_CLIENT_SECRET: random(),
    AUTH_SEALING_KEY: random(),
    AUTH_CALLBACK_URL: 'http://127.0.0.1:3000/api/v1/auth/callback',
    MEDIA_PRIVATE_KEY_BASE64: Buffer.from(
      keys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    ).toString('base64'),
  });
  return { media, config };
}
async function instructor(db, page, issuer) {
  const draft = await course(db);
  await db
    .insertInto('lesson_versions')
    .values({
      course_id: draft.courseId,
      version_id: draft.version,
      section_id: draft.section,
      lesson_id: draft.lesson,
      title: 'Lesson',
      position: 1,
    })
    .execute();
  const token = randomBytes(32).toString('base64url');
  await db
    .insertInto('user_roles')
    .values({ role_code: 'INSTRUCTOR', user_id: draft.owner })
    .execute();
  await db
    .insertInto('app_sessions')
    .values({
      user_id: draft.owner,
      token_hash: digest(token),
      oidc_sid: randomUUID(),
      expires_at: new Date(Date.now() + 3600000),
    })
    .execute();
  await db.updateTable('users').set({ issuer }).where('id', '=', draft.owner).execute();
  await db
    .insertInto('auth_session_credentials')
    .values({
      token_hash: digest(token),
      sealed_refresh_token: random(),
      mfa: false,
      expires_at: new Date(Date.now() + 3600000),
    })
    .execute();
  await page.context().addCookies([
    { url: origin, name: 'elearn_session', value: token, httpOnly: true },
    { url: origin, name: 'elearn_csrf', value: csrfFor(token) },
  ]);
  return draft;
}
export async function fixture(t) {
  let db, admin, api, processing;
  t.after(async () => {
    await api?.close();
    await processing?.close();
    await db?.destroy();
    await admin?.destroy();
  });
  const { appConfig, adminConfig } = await startPostgres(t);
  db = createDatabase(appConfig, assert.fail);
  admin = createDatabase(adminConfig, assert.fail);
  await migrateDatabase(admin);
  const { store, env } = await objects(t, origin);
  const queue = await startBroker(t);
  const owner = worker();
  const credential = random();
  processing = processingApi({
    db,
    store,
    authenticate: async (token) => {
      assert.equal(digest(token) === digest(credential), true);
      return owner;
    },
  });
  const internal = await processing.listen({ host: '127.0.0.1', port: 0 });
  const { media, config } = settings(env, appConfig, store);
  api = await createApi(config);
  t.mock.method(api.get(PasswordEvents), 'latest', async () => undefined);
  await api.listen(0, '127.0.0.1');
  const port = api.getHttpServer().address().port;
  const page = await openApp(t, { origin, port, storage: env.R2_ENDPOINT, media });
  const draft = await instructor(db, page, config.auth.issuer);
  return { db, store, page, draft, queue, credential, internal, media };
}
