import type { ColumnType, GeneratedAlways } from 'kysely';

export type Generated<T> =
  T extends ColumnType<infer S, infer I, infer U>
    ? ColumnType<S, I | undefined, U>
    : ColumnType<T, T | undefined, T>;

export type Int8 = ColumnType<string, bigint | number | string, bigint | number | string>;

export type Json = JsonValue;

export type JsonArray = JsonValue[];

export type JsonObject = {
  [x: string]: JsonValue | undefined;
};

export type JsonPrimitive = boolean | number | string | null;

export type JsonValue = JsonArray | JsonObject | JsonPrimitive;

export type Timestamp = ColumnType<Date, Date | string, Date | string>;

export interface ApiRequests {
  actor_id: string;
  body_digest: string;
  expires_at: Timestamp;
  operation: string;
  request_key: string;
  response_status: number | null;
  result_ref: string | null;
}

export interface AppSessions {
  expires_at: Timestamp;
  oidc_sid: string;
  revoked_at: Timestamp | null;
  token_hash: string;
  user_id: string;
}

export interface AuditLog {
  action: string;
  actor_id: string | null;
  correlation_id: string;
  id: GeneratedAlways<string>;
  occurred_at: Generated<Timestamp>;
  outcome: string;
  reason: string;
  target_id: string;
  target_type: string;
}

export interface AuthLoginFlows {
  browser_hash: string;
  expires_at: Timestamp;
  nonce: string;
  return_to: string;
  state_hash: string;
  verifier: string;
}

export interface AuthSessionCredentials {
  created_at: Generated<Timestamp>;
  expires_at: Timestamp;
  id: Generated<string>;
  mfa: boolean;
  sealed_refresh_token: string;
  token_hash: string;
}

export interface CourseCategories {
  active: Generated<boolean>;
  id: Generated<string>;
  name: string;
  slug: string;
}

export interface CourseReviews {
  decided_at: Timestamp | null;
  id: Generated<string>;
  reason: string | null;
  reviewer_id: string | null;
  state: Generated<string>;
  submitted_at: Generated<Timestamp>;
  submitted_by: string;
  version_id: string;
}

export interface Courses {
  blocked_at: Timestamp | null;
  created_at: Generated<Timestamp>;
  id: Generated<string>;
  owner_id: string;
}

export interface CourseSections {
  id: Generated<string>;
  position: number;
  title: string;
  version_id: string;
}

export interface CourseVersions {
  category_id: string | null;
  course_id: string;
  description: Generated<string>;
  id: Generated<string>;
  lock_version: Generated<Int8>;
  published_at: Timestamp | null;
  revision: number;
  state: Generated<string>;
  title: string;
}

export interface Documents {
  clean_key: string | null;
  id: Generated<string>;
  lesson_id: string;
  size_bytes: Int8;
  source_key: string;
  state: string;
}

export interface Enrollments {
  course_id: string;
  enrolled_at: Generated<Timestamp>;
  revoked_at: Timestamp | null;
  user_id: string;
}

export interface Inbox {
  correlation_id: string;
  message_id: string;
  outcome: string;
  received_at: Generated<Timestamp>;
  source: string;
}

export interface LessonDocuments {
  document_id: string;
  lesson_id: string;
  name: string;
  version_id: string;
}

export interface LessonProgress {
  completed_at: Timestamp | null;
  course_id: string;
  last_seq: Generated<Int8>;
  lesson_id: string;
  playback_id: string;
  position_ms: Generated<Int8>;
  updated_at: Generated<Timestamp>;
  user_id: string;
  video_id: string;
}

export interface Lessons {
  course_id: string;
  id: Generated<string>;
}

export interface LessonVersions {
  course_id: string;
  description: Generated<string>;
  lesson_id: string;
  position: number;
  section_id: string;
  title: string;
  version_id: string;
  video_id: string | null;
}

export interface Notifications {
  created_at: Generated<Timestamp>;
  data: Json;
  event_key: string;
  id: Generated<string>;
  kind: string;
  read_at: Timestamp | null;
  user_id: string;
}

export interface Outbox {
  available_at: Generated<Timestamp>;
  command_id: string | null;
  correlation_id: string;
  dedupe_key: string;
  id: Generated<string>;
  last_error: string | null;
  lock_token: string | null;
  locked_until: Timestamp | null;
  payload: Json;
  sent_at: Timestamp | null;
  topic: string;
  tries: Generated<number>;
}

export interface ProcessingCases {
  assigned_to: string | null;
  closed_at: Timestamp | null;
  cycle: number;
  id: Generated<string>;
  job_id: string;
  opened_at: Generated<Timestamp>;
  reason: string;
  state: string;
}

export interface ProcessingCommands {
  confirmed_at: Timestamp | null;
  created_at: Generated<Timestamp>;
  generation: number;
  id: Generated<string>;
  job_id: string;
}

export interface Roles {
  code: string;
}

export interface UploadParts {
  confirmed_at: Timestamp | null;
  digest: string;
  etag: string | null;
  part_no: number;
  session_id: string;
  size_bytes: Int8;
}

export interface UploadSessions {
  bucket: string;
  content_type: string;
  correlation_id: string;
  expires_at: Timestamp;
  file_digest: string;
  file_name: string;
  id: Generated<string>;
  initiated_by: string;
  multipart_id: string | null;
  object_key: string;
  part_bytes: Int8;
  size_bytes: Int8;
  state: string;
  updated_at: Generated<Timestamp>;
  version_id: string;
  video_id: string;
}

export interface UserRoles {
  role_code: string;
  user_id: string;
}

export interface Users {
  created_at: Generated<Timestamp>;
  display_name: string;
  email: string;
  id: Generated<string>;
  issuer: string;
  status: Generated<string>;
  subject: string;
}

export interface VideoAssets {
  attempt_no: number;
  bucket: string;
  digest: string;
  height: Generated<number>;
  id: Generated<string>;
  job_id: string;
  kind: string;
  metadata: Generated<Json>;
  object_key: string;
  size_bytes: Int8;
}

export interface VideoHistory {
  actor_id: string | null;
  correlation_id: string;
  from_state: string | null;
  id: GeneratedAlways<string>;
  occurred_at: Generated<Timestamp>;
  reason: string;
  to_state: string;
  video_id: string;
}

export interface VideoProcessingAttempts {
  attempt_no: number;
  cycle: number;
  deadline_at: Timestamp;
  error_code: string | null;
  finished_at: Timestamp | null;
  generation: number;
  heartbeat_seq: Generated<Int8>;
  image_digest: string;
  job_id: string;
  lease_until: Timestamp;
  pod_uid: string;
  progress: Generated<Json>;
  report_digest: string | null;
  report_key: string | null;
  started_at: Generated<Timestamp>;
  state: string;
}

export interface VideoProcessingJobs {
  cycle: Generated<number>;
  generation: Generated<number>;
  id: Generated<string>;
  last_error: string | null;
  next_attempt_at: Timestamp | null;
  profile_version: string;
  updated_at: Generated<Timestamp>;
  video_id: string;
  winning_attempt: number | null;
}

export interface Videos {
  cleanup: Generated<string>;
  created_at: Generated<Timestamp>;
  created_by: string;
  duration_ms: Int8 | null;
  id: Generated<string>;
  lesson_id: string;
  profile_version: string;
  source_metadata: Generated<Json>;
  state: Generated<string>;
  updated_at: Generated<Timestamp>;
  verified_upload_id: string | null;
}

export interface DB {
  api_requests: ApiRequests;
  app_sessions: AppSessions;
  audit_log: AuditLog;
  auth_login_flows: AuthLoginFlows;
  auth_session_credentials: AuthSessionCredentials;
  course_categories: CourseCategories;
  course_reviews: CourseReviews;
  course_sections: CourseSections;
  course_versions: CourseVersions;
  courses: Courses;
  documents: Documents;
  enrollments: Enrollments;
  inbox: Inbox;
  lesson_documents: LessonDocuments;
  lesson_progress: LessonProgress;
  lesson_versions: LessonVersions;
  lessons: Lessons;
  notifications: Notifications;
  outbox: Outbox;
  processing_cases: ProcessingCases;
  processing_commands: ProcessingCommands;
  roles: Roles;
  upload_parts: UploadParts;
  upload_sessions: UploadSessions;
  user_roles: UserRoles;
  users: Users;
  video_assets: VideoAssets;
  video_history: VideoHistory;
  video_processing_attempts: VideoProcessingAttempts;
  video_processing_jobs: VideoProcessingJobs;
  videos: Videos;
}
