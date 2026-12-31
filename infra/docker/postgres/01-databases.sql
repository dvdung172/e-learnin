\getenv app_password LOCAL_APP_DB_PASSWORD
\getenv identity_password LOCAL_KEYCLOAK_DB_PASSWORD

CREATE ROLE elearn_app LOGIN PASSWORD :'app_password';
CREATE ROLE elearn_identity LOGIN PASSWORD :'identity_password';

CREATE DATABASE elearn OWNER elearn_app;
CREATE DATABASE keycloak OWNER elearn_identity;

REVOKE CONNECT ON DATABASE elearn FROM PUBLIC;
REVOKE CONNECT ON DATABASE keycloak FROM PUBLIC;
