-- Grant pgsage_readonly read access to the chinook fixture schema now that it
-- exists. The pgsage app schema (public) is created later via migrations
-- (node-pg-migrate), so its grants are set up as default privileges below —
-- any table created in `public` after this point is automatically readable.

GRANT USAGE ON SCHEMA chinook TO pgsage_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA chinook TO pgsage_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA chinook GRANT SELECT ON TABLES TO pgsage_readonly;

GRANT USAGE ON SCHEMA public TO pgsage_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO pgsage_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO pgsage_readonly;
