import { describe, it, expect, afterEach } from "vitest";
import type pg from "pg";
import { createPool, createReadonlyPool } from "./pool.js";

const DB_URL = process.env["DATABASE_URL"];

describe("createPool() / createReadonlyPool() — session options", () => {
  it("does not force read-only sessions on the admin pool", async () => {
    const pool = createPool("postgres://localhost/x");
    expect((pool as unknown as { options: { options: string } }).options.options).not.toContain(
      "default_transaction_read_only",
    );
    await pool.end();
  });

  it("forces read-only sessions on the read-only pool", async () => {
    const pool = createReadonlyPool("postgres://localhost/x", { statementTimeout: 1000 });
    const sessionOptions = (pool as unknown as { options: { options: string } }).options.options;
    expect(sessionOptions).toContain("-c default_transaction_read_only=on");
    expect(sessionOptions).toContain("-c statement_timeout=1000");
    await pool.end();
  });
});

describe.skipIf(!DB_URL)("createReadonlyPool() — integration (real Postgres)", () => {
  let pool: InstanceType<typeof pg.Pool> | undefined;

  afterEach(async () => {
    await pool?.end();
  });

  it("rejects writes even when connected as the admin role", async () => {
    pool = createReadonlyPool(DB_URL!);
    await expect(pool.query("CREATE TEMP TABLE pgsage_ro_check (id int)")).rejects.toThrow(
      /read-only transaction/i,
    );
  });

  it("applies the pool-level statement timeout", async () => {
    pool = createReadonlyPool(DB_URL!, { statementTimeout: 4321 });
    const res = await pool.query<{ t: string }>("SELECT current_setting('statement_timeout') AS t");
    expect(res.rows[0]?.t).toBe("4321ms");
  });
});

const READONLY_URL = process.env["DATABASE_READONLY_URL"];

describe.skipIf(!READONLY_URL)("read-only role grants — integration (real Postgres)", () => {
  let pool: InstanceType<typeof pg.Pool> | undefined;

  afterEach(async () => {
    await pool?.end();
  });

  it("can read the agent tables", async () => {
    pool = createReadonlyPool(READONLY_URL!);
    for (const table of ["public.geography", "public.variables", "public.estimates"]) {
      await expect(pool.query(`SELECT 1 FROM ${table} LIMIT 1`)).resolves.toBeDefined();
    }
  });

  it.each(["public.schema_embeddings", "public.pgmigrations"])(
    "cannot read housekeeping table %s",
    async (table) => {
      pool = createReadonlyPool(READONLY_URL!);
      await expect(pool.query(`SELECT 1 FROM ${table} LIMIT 1`)).rejects.toThrow(
        /permission denied/i,
      );
    },
  );
});
