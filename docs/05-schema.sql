-- Phase 5. Chạy một lần trên DB thử nghiệm trống, không dùng schema Keycloak.
BEGIN;
CREATE SCHEMA elearn;
SET LOCAL search_path = elearn, pg_catalog;
CREATE DOMAIN sha256_hex AS text CHECK (VALUE ~ '^[0-9a-f]{64}$');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer text NOT NULL, subject text NOT NULL, email text NOT NULL,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOCKED')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (issuer,subject)
);
CREATE INDEX users_email ON users (lower(email));
CREATE TABLE roles (code text PRIMARY KEY);
INSERT INTO roles VALUES ('STUDENT'),('INSTRUCTOR'),('ADMIN'),('REVIEWER'),('OPERATOR');
CREATE TABLE user_roles (
  user_id uuid REFERENCES users, role_code text REFERENCES roles,
  PRIMARY KEY (user_id,role_code)
);
CREATE INDEX by_role ON user_roles(role_code,user_id);
CREATE TABLE app_sessions (
  token_hash sha256_hex PRIMARY KEY, user_id uuid NOT NULL REFERENCES users,
  oidc_sid text NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX active_sessions ON app_sessions(user_id,oidc_sid) WHERE revoked_at IS NULL;
CREATE INDEX session_expiry ON app_sessions(expires_at);

CREATE TABLE course_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE NOT NULL,
  name text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES users,
  blocked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX owner_courses ON courses(owner_id,created_at DESC,id);
CREATE TABLE course_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES courses,
  revision integer NOT NULL CHECK(revision>0), lock_version bigint NOT NULL DEFAULT 1,
  category_id uuid REFERENCES course_categories, title text NOT NULL, description text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'DRAFT' CHECK (state IN
    ('DRAFT','IN_REVIEW','RETURNED','APPROVED','PUBLISHED','ARCHIVED','REMOVED')),
  published_at timestamptz, UNIQUE(course_id,revision), UNIQUE(course_id,id),
  CHECK (state <> 'PUBLISHED' OR published_at IS NOT NULL)
);
CREATE UNIQUE INDEX one_working_copy ON course_versions(course_id)
  WHERE state IN ('DRAFT','IN_REVIEW','RETURNED','APPROVED');
CREATE UNIQUE INDEX one_published ON course_versions(course_id) WHERE state='PUBLISHED';
CREATE INDEX catalog ON course_versions(category_id,published_at DESC,id) WHERE state='PUBLISHED';
CREATE INDEX published_feed ON course_versions(published_at DESC,id) WHERE state='PUBLISHED';
CREATE TABLE course_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version_id uuid NOT NULL REFERENCES course_versions,
  submitted_by uuid NOT NULL REFERENCES users, reviewer_id uuid REFERENCES users,
  submitted_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, reason text,
  state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','WITHDRAWN','APPROVED','RETURNED')),
  CHECK(reviewer_id IS DISTINCT FROM submitted_by),
  CHECK((state='OPEN')=(decided_at IS NULL)),
  CHECK(state NOT IN ('APPROVED','RETURNED') OR
       (reviewer_id IS NOT NULL AND coalesce(btrim(reason),'') <> ''))
);
CREATE UNIQUE INDEX open_review ON course_reviews(version_id) WHERE state='OPEN';
CREATE INDEX review_history ON course_reviews(version_id,submitted_at DESC);
CREATE INDEX review_queue ON course_reviews(submitted_at,id) WHERE state='OPEN';
CREATE TABLE course_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version_id uuid NOT NULL REFERENCES course_versions,
  title text NOT NULL, position integer NOT NULL CHECK(position>0),
  UNIQUE(version_id,id), UNIQUE(version_id,position) DEFERRABLE INITIALLY IMMEDIATE
);
-- Danh tính bài ổn định qua các bản phát hành.
CREATE TABLE lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES courses,
  UNIQUE(course_id,id)
);
CREATE TABLE videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lesson_id uuid NOT NULL REFERENCES lessons,
  created_by uuid NOT NULL REFERENCES users, created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'CREATED' CHECK(state IN
    ('CREATED','UPLOADING','UPLOADED','QUEUED','PROCESSING','COMPLETED','UPLOAD_FAILED',
     'PROCESSING_FAILED','RETRYING','DEAD_LETTER','CANCELLED')),
  profile_version text NOT NULL, duration_ms bigint CHECK(duration_ms>0),
  source_metadata jsonb NOT NULL DEFAULT '{}', verified_upload_id uuid,
  cleanup text NOT NULL DEFAULT 'LIVE' CHECK(cleanup IN ('LIVE','PENDING','DELETED')),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(lesson_id,id),
  CHECK(state <> 'COMPLETED' OR (duration_ms IS NOT NULL AND verified_upload_id IS NOT NULL))
);
CREATE INDEX video_status ON videos(state,updated_at,id);
CREATE INDEX video_cleanup ON videos(updated_at,id) WHERE cleanup='PENDING';
CREATE TABLE lesson_versions (
  course_id uuid NOT NULL, version_id uuid NOT NULL, section_id uuid NOT NULL,
  lesson_id uuid NOT NULL, video_id uuid, title text NOT NULL, description text NOT NULL DEFAULT '',
  position integer NOT NULL CHECK(position>0), PRIMARY KEY(version_id,lesson_id),
  FOREIGN KEY(course_id,version_id) REFERENCES course_versions(course_id,id),
  FOREIGN KEY(version_id,section_id) REFERENCES course_sections(version_id,id),
  FOREIGN KEY(course_id,lesson_id) REFERENCES lessons(course_id,id),
  FOREIGN KEY(lesson_id,video_id) REFERENCES videos(lesson_id,id),
  UNIQUE(section_id,position) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX video_references ON lesson_versions(video_id) WHERE video_id IS NOT NULL;
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lesson_id uuid NOT NULL REFERENCES lessons,
  source_key text NOT NULL UNIQUE, clean_key text UNIQUE, size_bytes bigint NOT NULL CHECK(size_bytes>0),
  state text NOT NULL CHECK(state IN ('UPLOADING','SCANNING','CLEAN','REJECTED','DELETED')),
  CHECK(state<>'CLEAN' OR clean_key IS NOT NULL), UNIQUE(lesson_id,id)
);
CREATE TABLE lesson_documents (
  version_id uuid, lesson_id uuid, document_id uuid, name text NOT NULL,
  PRIMARY KEY(version_id,lesson_id,document_id),
  FOREIGN KEY(version_id,lesson_id) REFERENCES lesson_versions(version_id,lesson_id),
  FOREIGN KEY(lesson_id,document_id) REFERENCES documents(lesson_id,id)
);
CREATE INDEX document_refs ON lesson_documents(document_id);

CREATE TABLE upload_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), video_id uuid NOT NULL REFERENCES videos,
  version_id uuid NOT NULL REFERENCES course_versions, initiated_by uuid NOT NULL REFERENCES users,
  bucket text NOT NULL, object_key text NOT NULL, multipart_id text,
  file_name text NOT NULL, content_type text NOT NULL, size_bytes bigint NOT NULL CHECK(size_bytes>0),
  part_bytes bigint NOT NULL CHECK(part_bytes BETWEEN 5242880 AND 5368709120),
  file_digest sha256_hex NOT NULL, correlation_id uuid NOT NULL,
  state text NOT NULL CHECK(state IN ('CREATING','OPEN','COMPLETING','VERIFIED','ABORTED','EXPIRED','FAILED')),
  expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(bucket,object_key), UNIQUE(video_id,id),
  CHECK(size_bytes <= part_bytes*10000),
  CHECK(state NOT IN ('OPEN','COMPLETING','VERIFIED') OR multipart_id IS NOT NULL)
);
CREATE UNIQUE INDEX one_upload ON upload_sessions(video_id)
  WHERE state IN ('CREATING','OPEN','COMPLETING','VERIFIED');
CREATE INDEX upload_reconcile ON upload_sessions(state,updated_at,id);
ALTER TABLE videos ADD FOREIGN KEY(id,verified_upload_id) REFERENCES upload_sessions(video_id,id);
CREATE TABLE upload_parts (
  session_id uuid REFERENCES upload_sessions, part_no integer CHECK(part_no BETWEEN 1 AND 10000),
  size_bytes bigint NOT NULL CHECK(size_bytes>0), digest sha256_hex NOT NULL,
  etag text, confirmed_at timestamptz, PRIMARY KEY(session_id,part_no),
  CHECK(confirmed_at IS NULL OR etag IS NOT NULL)
);

-- videos.state là trạng thái hiển thị. Job lưu điều phối, không sao chép state.
CREATE TABLE video_processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), video_id uuid NOT NULL REFERENCES videos,
  profile_version text NOT NULL, generation integer NOT NULL DEFAULT 1 CHECK(generation>0),
  cycle integer NOT NULL DEFAULT 1 CHECK(cycle>0), next_attempt_at timestamptz,
  winning_attempt integer, last_error text, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(video_id,profile_version)
);
CREATE INDEX due_jobs ON video_processing_jobs(next_attempt_at,id) WHERE next_attempt_at IS NOT NULL;
CREATE TABLE processing_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES video_processing_jobs,
  generation integer NOT NULL CHECK(generation>0), created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz, UNIQUE(job_id,generation)
);
CREATE TABLE video_processing_attempts (
  job_id uuid, attempt_no integer CHECK(attempt_no>0), generation integer NOT NULL,
  cycle integer NOT NULL CHECK(cycle>0), pod_uid uuid NOT NULL, heartbeat_seq bigint NOT NULL DEFAULT 0,
  state text NOT NULL CHECK(state IN ('RUNNING','VERIFYING','EXPIRED','FAILED','SUCCEEDED','CANCELLED')),
  started_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz NOT NULL,
  deadline_at timestamptz NOT NULL, finished_at timestamptz, progress jsonb NOT NULL DEFAULT '{}',
  error_code text, report_key text UNIQUE, report_digest sha256_hex, image_digest text NOT NULL,
  PRIMARY KEY(job_id,attempt_no), UNIQUE(job_id,generation),
  FOREIGN KEY(job_id,generation) REFERENCES processing_commands(job_id,generation),
  CHECK(lease_until<=deadline_at),
  CHECK((finished_at IS NULL)=(state IN ('RUNNING','VERIFYING'))),
  CHECK(state NOT IN ('VERIFYING','SUCCEEDED') OR (report_key IS NOT NULL AND report_digest IS NOT NULL))
);
CREATE UNIQUE INDEX active_attempt ON video_processing_attempts(job_id)
  WHERE state IN ('RUNNING','VERIFYING');
CREATE UNIQUE INDEX one_success ON video_processing_attempts(job_id) WHERE state='SUCCEEDED';
CREATE INDEX expiring_attempts ON video_processing_attempts(lease_until,job_id)
  WHERE state IN ('RUNNING','VERIFYING');
ALTER TABLE video_processing_jobs ADD FOREIGN KEY(id,winning_attempt)
  REFERENCES video_processing_attempts(job_id,attempt_no);
CREATE TABLE video_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL, attempt_no integer NOT NULL,
  kind text NOT NULL CHECK(kind IN ('MASTER','VARIANT','THUMBNAIL','INVENTORY')),
  height integer NOT NULL DEFAULT 0, bucket text NOT NULL, object_key text NOT NULL,
  size_bytes bigint NOT NULL CHECK(size_bytes>0), digest sha256_hex NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}', UNIQUE(bucket,object_key), UNIQUE(job_id,attempt_no,kind,height),
  FOREIGN KEY(job_id,attempt_no) REFERENCES video_processing_attempts(job_id,attempt_no),
  CHECK((kind='VARIANT' AND height IN (360,480,720,1080)) OR (kind<>'VARIANT' AND height=0))
);
CREATE TABLE processing_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES video_processing_jobs,
  cycle integer NOT NULL, reason text NOT NULL, assigned_to uuid REFERENCES users,
  state text NOT NULL CHECK(state IN ('OPEN','RECOVERING','CLOSED')),
  opened_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz,
  CHECK((state='CLOSED')=(closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_case ON processing_cases(job_id) WHERE state<>'CLOSED';
CREATE INDEX case_queue ON processing_cases(state,opened_at,id);
CREATE TABLE video_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, video_id uuid NOT NULL REFERENCES videos,
  from_state text, to_state text NOT NULL, reason text NOT NULL, correlation_id uuid NOT NULL,
  actor_id uuid REFERENCES users, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX history_by_video ON video_history(video_id,id DESC);

CREATE TABLE inbox (
  source text, message_id text, outcome text NOT NULL, correlation_id uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(source,message_id)
);
CREATE TABLE outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), topic text NOT NULL, dedupe_key text NOT NULL,
  command_id uuid UNIQUE REFERENCES processing_commands, payload jsonb NOT NULL,
  correlation_id uuid NOT NULL, available_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz, lock_token uuid, sent_at timestamptz,
  tries integer NOT NULL DEFAULT 0 CHECK(tries>=0), last_error text,
  UNIQUE(topic,dedupe_key), CHECK((locked_until IS NULL)=(lock_token IS NULL))
);
CREATE INDEX pending_outbox ON outbox(available_at,id) WHERE sent_at IS NULL;
CREATE TABLE api_requests (
  actor_id uuid REFERENCES users, operation text, request_key text,
  body_digest sha256_hex NOT NULL, response_status integer, result_ref text,
  expires_at timestamptz NOT NULL, PRIMARY KEY(actor_id,operation,request_key)
);
CREATE INDEX requests_expiry ON api_requests(expires_at);
CREATE TABLE enrollments (
  user_id uuid REFERENCES users, course_id uuid REFERENCES courses,
  enrolled_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
  PRIMARY KEY(user_id,course_id)
);
CREATE INDEX roster ON enrollments(course_id,user_id) WHERE revoked_at IS NULL;
CREATE INDEX library ON enrollments(user_id,enrolled_at DESC,course_id) WHERE revoked_at IS NULL;
CREATE TABLE lesson_progress (
  user_id uuid, course_id uuid NOT NULL, lesson_id uuid, video_id uuid NOT NULL,
  playback_id uuid NOT NULL, last_seq bigint NOT NULL DEFAULT 0 CHECK(last_seq>=0),
  position_ms bigint NOT NULL DEFAULT 0 CHECK(position_ms>=0),
  completed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,lesson_id),
  FOREIGN KEY(user_id,course_id) REFERENCES enrollments(user_id,course_id),
  FOREIGN KEY(course_id,lesson_id) REFERENCES lessons(course_id,id),
  FOREIGN KEY(lesson_id,video_id) REFERENCES videos(lesson_id,id)
);
CREATE INDEX resume_course ON lesson_progress(user_id,course_id,updated_at DESC);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
  event_key text NOT NULL, kind text NOT NULL, data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz, UNIQUE(user_id,event_key)
);
CREATE INDEX notification_feed ON notifications(user_id,created_at DESC,id);
CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES users,
  action text NOT NULL, target_type text NOT NULL, target_id uuid NOT NULL,
  reason text NOT NULL, outcome text NOT NULL, correlation_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX audit_target ON audit_log(target_type,target_id,id DESC);
CREATE INDEX audit_trace ON audit_log(correlation_id);
COMMIT;
