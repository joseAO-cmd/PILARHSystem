#!/usr/bin/env bash
set -eu

psql --set=ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=database_name="$POSTGRES_DB" \
  --set=app_password="$APP_DB_PASSWORD" \
  --set=migration_password="$MIGRATION_DB_PASSWORD" <<'SQL'
CREATE ROLE dcm_migrator LOGIN PASSWORD :'migration_password';
CREATE ROLE dcm_app LOGIN PASSWORD :'app_password';
GRANT CONNECT ON DATABASE :"database_name" TO dcm_migrator, dcm_app;
GRANT USAGE, CREATE ON SCHEMA public TO dcm_migrator;
GRANT USAGE ON SCHEMA public TO dcm_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcm_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcm_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcm_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcm_app;
SQL
