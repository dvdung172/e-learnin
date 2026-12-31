import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { source } from '../../../tests/integration/source.mjs';
import { createApi } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { ApiDatabase } from '../dist/database.js';
import { PasswordEvents } from '../dist/identity/auth/password-events.js';
import { csrfFor, digest, randomToken } from '../dist/identity/auth/secrets.js';

const issuer = 'http://127.0.0.1:8080/realms/video';
const origin = 'http://127.0.0.1:5173';

export async function startVideoApi(t, appConfig) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const config = readApiConfig({
    API_DB_PORT: String(appConfig.port),
    API_DB_PASSWORD: appConfig.password,
    API_LOG_LEVEL: 'silent',
    NODE_ENV: 'test',
    VIDEO_ENABLED: 'true',
    AUTH_ENABLED: 'true',
    AUTH_LOCAL_HTTP: 'true',
    API_CORS_ORIGINS: origin,
    AUTH_WEB_ORIGIN: origin,
    AUTH_ISSUER: issuer,
    AUTH_CLIENT_SECRET: randomToken(),
    AUTH_EVENT_CLIENT_SECRET: randomToken(),
    AUTH_SEALING_KEY: randomBytes(32).toString('hex'),
    AUTH_CALLBACK_URL: 'http://127.0.0.1:3000/api/v1/auth/callback',
    R2_ENDPOINT: 'http://127.0.0.1:1',
    R2_SOURCE_BUCKET: 'video-source',
    R2_OUTPUT_BUCKET: 'video-output',
    R2_ACCESS_KEY_ID: randomUUID(),
    R2_SECRET_ACCESS_KEY: randomToken(),
    MEDIA_PRIVATE_KEY_BASE64: Buffer.from(
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
    ).toString('base64'),
  });
  const app = await createApi(config);
  t.after(() => app.close());
  t.mock.method(app.get(PasswordEvents), 'latest', async () => undefined);
  await app.init();
  return { server: app.getHttpAdapter().getInstance(), db: app.get(ApiDatabase).client };
}

export async function actor(pool, role, userId) {
  const id = userId ?? randomUUID();
  if (userId) await pool.query('UPDATE elearn.users SET issuer=$1 WHERE id=$2', [issuer, id]);
  else
    await pool.query(
      "INSERT INTO elearn.users(id,issuer,subject,email,display_name) VALUES ($1,$2,$3,'video@example.invalid','Video')",
      [id, issuer, randomUUID()],
    );
  await pool.query('INSERT INTO elearn.user_roles VALUES ($1,$2) ON CONFLICT DO NOTHING', [
    id,
    role,
  ]);
  const token = randomToken();
  const hash = digest(token);
  await pool.query(
    "INSERT INTO elearn.app_sessions(token_hash,user_id,oidc_sid,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
    [hash, id, randomUUID()],
  );
  await pool.query(
    "INSERT INTO elearn.auth_session_credentials(token_hash,sealed_refresh_token,mfa,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
    [hash, randomToken(), role === 'ADMIN'],
  );
  return {
    id,
    headers: { origin, cookie: 'elearn_session=' + token, 'x-csrf-token': csrfFor(token) },
  };
}

async function masterAsset(pool, item) {
  const job = randomUUID();
  const hash = digest(item.videoId);
  await pool.query(
    'INSERT INTO elearn.video_processing_jobs(id,video_id,profile_version) VALUES ($1,$2,$3)',
    [job, item.videoId, item.profileVersion],
  );
  await pool.query('INSERT INTO elearn.processing_commands(job_id,generation) VALUES ($1,1)', [
    job,
  ]);
  await pool.query(
    `INSERT INTO elearn.video_processing_attempts
      (job_id,attempt_no,generation,cycle,pod_uid,state,lease_until,deadline_at,finished_at,report_key,report_digest,image_digest)
      VALUES ($1,1,1,1,$2,'SUCCEEDED',now(),now(),now(),$3,$4,$5)`,
    [job, randomUUID(), job + '/report', hash, 'sha256:' + hash],
  );
  await pool.query('UPDATE elearn.video_processing_jobs SET winning_attempt=1 WHERE id=$1', [job]);
  const path = [item.videoId, item.profileVersion, job, '1', 'master.m3u8'].join('/');
  await pool.query(
    `INSERT INTO elearn.video_assets(job_id,attempt_no,kind,bucket,object_key,size_bytes,digest)
     VALUES ($1,1,'MASTER','video-output',$2,128,$3)`,
    [job, path, hash],
  );
  return '/' + path;
}

export async function readyVideo(db, pool) {
  const item = await source(db);
  await pool.query("UPDATE elearn.upload_sessions SET state='VERIFIED' WHERE id=$1", [
    item.uploadSessionId,
  ]);
  const {
    rows: [video],
  } = await pool.query(
    `UPDATE elearn.videos SET state='COMPLETED', verified_upload_id=$1, duration_ms=60000
      WHERE id=$2 RETURNING lesson_id,created_by`,
    [item.uploadSessionId, item.videoId],
  );
  const {
    rows: [lesson],
  } = await pool.query('SELECT version_id FROM elearn.lesson_versions WHERE video_id=$1', [
    item.videoId,
  ]);
  return {
    course: item.courseId,
    video: item.videoId,
    lesson: video.lesson_id,
    version: lesson.version_id,
    owner: await actor(pool, 'INSTRUCTOR', video.created_by),
    manifest: await masterAsset(pool, item),
  };
}
