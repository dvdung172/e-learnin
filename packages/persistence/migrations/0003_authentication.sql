CREATE TABLE elearn.auth_login_flows (
  state_hash elearn.sha256_hex PRIMARY KEY,
  browser_hash elearn.sha256_hex NOT NULL,
  nonce text NOT NULL,
  verifier text NOT NULL,
  return_to text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_login_flows_expiry ON elearn.auth_login_flows(expires_at);

CREATE TABLE elearn.auth_session_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash elearn.sha256_hex NOT NULL UNIQUE REFERENCES elearn.app_sessions(token_hash) ON DELETE CASCADE,
  sealed_refresh_token text NOT NULL,
  mfa boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX auth_session_credentials_expiry ON elearn.auth_session_credentials(expires_at);
CREATE INDEX app_sessions_oidc_sid ON elearn.app_sessions(oidc_sid) WHERE revoked_at IS NULL;

GRANT SELECT, INSERT, DELETE ON elearn.auth_login_flows, elearn.auth_session_credentials TO elearn_app;
