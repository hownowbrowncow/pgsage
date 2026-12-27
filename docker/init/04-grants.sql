-- Grant pgsage_readonly read access to the chinook fixture schema (used by
-- the integration tests) now that it exists. The pgsage app tables in
-- `public` are created later by migrations, which grant SELECT on the
-- agent-queryable tables explicitly. There are deliberately no default
-- privileges in `public`: new tables are not readable unless granted.

GRANT USAGE ON SCHEMA chinook TO pgsage_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA chinook TO pgsage_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA chinook GRANT SELECT ON TABLES TO pgsage_readonly;

GRANT USAGE ON SCHEMA public TO pgsage_readonly;
