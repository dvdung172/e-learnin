SET LOCAL search_path = pg_catalog, public;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'elearn_reporting') THEN
    CREATE ROLE elearn_reporting NOLOGIN;
  END IF;
END
$roles$;

ALTER DATABASE elearn OWNER TO postgres;
GRANT CONNECT ON DATABASE elearn TO elearn_app;
GRANT USAGE ON SCHEMA elearn TO elearn_app, elearn_reporting;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA elearn TO elearn_app;
REVOKE UPDATE, DELETE ON elearn.audit_log, elearn.video_history FROM elearn_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA elearn TO elearn_app;

GRANT SELECT (id, created_at) ON elearn.courses TO elearn_reporting;
GRANT SELECT (course_id, enrolled_at, revoked_at) ON elearn.enrollments TO elearn_reporting;
