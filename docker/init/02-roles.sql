-- Read-only role used by the executor stage. No write/DDL grants at the DB
-- level — this is defense in depth beneath the AST validator, not the only
-- line of defense.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'pgsage_readonly') THEN
    CREATE ROLE pgsage_readonly LOGIN PASSWORD 'pgsage_readonly';
  END IF;
END
$$;

-- No superuser/createdb/createrole privileges, ever.
ALTER ROLE pgsage_readonly NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

-- Explicitly revoke write access on the database itself as a first layer.
REVOKE ALL ON DATABASE pgsage FROM pgsage_readonly;
GRANT CONNECT ON DATABASE pgsage TO pgsage_readonly;
