import type { MigrationBuilder } from "node-pg-migrate";

export const shorthands = undefined;

// The read-only role may only read the tables the agent is allowed to query.
// Previously it had SELECT on every current and future table in `public`,
// including schema_embeddings and pgmigrations. Skips cleanly when the role
// doesn't exist (e.g. a database not provisioned by docker/init).

const AGENT_TABLES = ["public.geography", "public.variables", "public.estimates"];

export async function up(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'pgsage_readonly') THEN
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM pgsage_readonly;
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM pgsage_readonly;
        GRANT SELECT ON ${AGENT_TABLES.join(", ")} TO pgsage_readonly;
      END IF;
    END
    $$;
  `);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'pgsage_readonly') THEN
        GRANT SELECT ON ALL TABLES IN SCHEMA public TO pgsage_readonly;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO pgsage_readonly;
      END IF;
    END
    $$;
  `);
}
