#!/bin/sh
# App role without superuser rights (ADR-0006): owns only the schema "app". Runs only on the first start with an
# empty volume. The password comes from APP_DB_PASSWORD and is inserted safely via a psql variable.
set -eu
psql -v ON_ERROR_STOP=1 -v app_password="$APP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'EOSQL'
CREATE ROLE app LOGIN PASSWORD :'app_password';
CREATE SCHEMA app AUTHORIZATION app;
ALTER ROLE app SET search_path = app;
ALTER ROLE app SET statement_timeout = '5s';
REVOKE ALL ON DATABASE :"DBNAME" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO app;
EOSQL
