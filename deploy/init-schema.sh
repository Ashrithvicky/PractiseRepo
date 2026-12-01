#!/bin/sh
(
  set -eu
  STAYDESK_APP_DB_PASSWORD="$(cat /run/secrets/app_db_password)"
  case "$STAYDESK_APP_DB_PASSWORD" in
    *[!0-9a-f]*|'') echo >&2 'app_db_password must be lowercase hexadecimal'; exit 1 ;;
  esac
  if [ "${#STAYDESK_APP_DB_PASSWORD}" -lt 32 ]; then
    echo >&2 'app_db_password must contain at least 32 characters'
    exit 1
  fi
  export STAYDESK_APP_DB_PASSWORD
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password STAYDESK_APP_DB_PASSWORD
BEGIN;
CREATE ROLE staydesk_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
REVOKE ALL ON DATABASE staydesk_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE staydesk_dev TO staydesk_app;
CREATE SCHEMA staydesk_app_dev AUTHORIZATION staydesk_app;
COMMIT;
SQL
)
