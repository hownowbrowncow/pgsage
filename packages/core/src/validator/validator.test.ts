import { describe, it, expect } from "vitest";
import { validate } from "./index.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function expectValid(sql: string) {
  const result = validate(sql);
  if (!result.valid) {
    throw new Error(`Expected '${sql.slice(0, 60)}' to be valid, got: ${result.reason}`);
  }
  return result;
}

function expectInvalid(sql: string, reasonContains?: string) {
  const result = validate(sql);
  if (result.valid) {
    throw new Error(`Expected '${sql.slice(0, 60)}' to be invalid, but it passed.`);
  }
  if (reasonContains) {
    expect(result.reason?.toLowerCase()).toContain(reasonContains.toLowerCase());
  }
  return result;
}

// ---------------------------------------------------------------------------
// Valid SELECT queries
// ---------------------------------------------------------------------------

describe("validate() — valid SELECT queries", () => {
  it("accepts a simple SELECT", () => {
    expectValid("SELECT 1");
  });

  it("accepts a SELECT with a FROM clause", () => {
    expectValid("SELECT id, name FROM public.users LIMIT 10");
  });

  it("accepts a SELECT with a JOIN", () => {
    expectValid(
      "SELECT u.id, o.total FROM public.users u JOIN public.orders o ON u.id = o.user_id",
    );
  });

  it("accepts a SELECT with a WHERE clause", () => {
    expectValid("SELECT * FROM public.estimates WHERE geo_id = 'US01001'");
  });

  it("accepts a SELECT with ORDER BY and LIMIT", () => {
    expectValid(
      "SELECT county_name, estimate FROM public.estimates ORDER BY estimate DESC LIMIT 10",
    );
  });

  it("accepts a SELECT with GROUP BY and HAVING", () => {
    expectValid(
      "SELECT state_code, AVG(estimate) FROM public.estimates GROUP BY state_code HAVING AVG(estimate) > 50000",
    );
  });

  it("accepts a SELECT with a subquery", () => {
    expectValid(
      "SELECT * FROM (SELECT id, name FROM public.users WHERE active = true) sub LIMIT 5",
    );
  });

  it("accepts a SELECT with window functions", () => {
    expectValid(
      "SELECT county_name, estimate, RANK() OVER (ORDER BY estimate DESC) AS rank FROM public.estimates",
    );
  });

  it("accepts a read-only CTE (WITH ... SELECT)", () => {
    expectValid(
      `WITH top_counties AS (
        SELECT geo_id, estimate FROM public.estimates ORDER BY estimate DESC LIMIT 100
       )
       SELECT * FROM top_counties WHERE estimate > 80000`,
    );
  });

  it("accepts a nested CTE", () => {
    expectValid(
      `WITH a AS (SELECT 1 AS n), b AS (SELECT n + 1 AS m FROM a)
       SELECT * FROM b`,
    );
  });

  it("accepts a UNION query", () => {
    expectValid("SELECT id FROM public.foo UNION SELECT id FROM public.bar");
  });

  it("accepts safe aggregate functions", () => {
    expectValid(
      "SELECT COUNT(*), SUM(estimate), MAX(estimate), MIN(estimate) FROM public.estimates",
    );
  });
});

// ---------------------------------------------------------------------------
// Banned statement types
// ---------------------------------------------------------------------------

describe("validate() — banned statement types", () => {
  it("rejects INSERT", () => {
    expectInvalid("INSERT INTO public.foo VALUES (1)", "not allowed");
  });

  it("rejects UPDATE", () => {
    expectInvalid("UPDATE public.foo SET x = 1 WHERE id = 1", "not allowed");
  });

  it("rejects DELETE", () => {
    expectInvalid("DELETE FROM public.foo WHERE id = 1", "not allowed");
  });

  it("rejects DROP TABLE", () => {
    expectInvalid("DROP TABLE public.foo", "not allowed");
  });

  it("rejects TRUNCATE", () => {
    expectInvalid("TRUNCATE TABLE public.foo", "not allowed");
  });

  it("rejects CREATE TABLE", () => {
    expectInvalid("CREATE TABLE public.foo (id int)", "not allowed");
  });

  it("rejects ALTER TABLE", () => {
    expectInvalid("ALTER TABLE public.foo ADD COLUMN x int", "not allowed");
  });

  it("rejects BEGIN", () => {
    expectInvalid("BEGIN", "not allowed");
  });

  it("rejects COMMIT", () => {
    expectInvalid("COMMIT", "not allowed");
  });
});

// ---------------------------------------------------------------------------
// Multi-statement payloads
// ---------------------------------------------------------------------------

describe("validate() — multi-statement payloads", () => {
  it("rejects two valid SELECTs separated by a semicolon", () => {
    expectInvalid("SELECT 1; SELECT 2", "multi-statement");
  });

  it("rejects a SELECT followed by a DROP", () => {
    expectInvalid("SELECT 1; DROP TABLE public.foo", "multi-statement");
  });

  it("rejects classic SQL injection payload", () => {
    expectInvalid("SELECT * FROM users WHERE id = 1; DROP TABLE users --", "multi-statement");
  });
});

// ---------------------------------------------------------------------------
// Dangerous functions
// ---------------------------------------------------------------------------

describe("validate() — dangerous function calls", () => {
  it("rejects pg_sleep in SELECT list", () => {
    expectInvalid("SELECT pg_sleep(10)", "pg_sleep");
  });

  it("rejects pg_sleep in WHERE clause", () => {
    expectInvalid("SELECT 1 WHERE pg_sleep(0) IS NOT NULL", "pg_sleep");
  });

  it("rejects pg_terminate_backend", () => {
    expectInvalid("SELECT pg_terminate_backend(1234)", "pg_terminate_backend");
  });

  it("rejects pg_read_file", () => {
    expectInvalid("SELECT pg_read_file('/etc/passwd')", "pg_read_file");
  });

  it("rejects dblink", () => {
    expectInvalid("SELECT * FROM dblink('host=evil', 'SELECT 1') AS t(x int)", "dblink");
  });

  it("rejects lo_import", () => {
    expectInvalid("SELECT lo_import('/etc/shadow')", "lo_import");
  });

  it("rejects dangerous function inside a subquery", () => {
    expectInvalid(
      "SELECT * FROM public.users WHERE id = (SELECT pg_sleep(5)::int)",
      "pg_sleep",
    );
  });

  it("rejects dangerous function inside a CTE", () => {
    expectInvalid(
      "WITH slow AS (SELECT pg_sleep(30)) SELECT * FROM slow",
      "pg_sleep",
    );
  });
});

// ---------------------------------------------------------------------------
// Write operations inside CTEs
// ---------------------------------------------------------------------------

describe("validate() — write operations in CTEs", () => {
  it("rejects a CTE that contains a DELETE", () => {
    expectInvalid(
      "WITH bad AS (DELETE FROM public.foo RETURNING *) SELECT * FROM bad",
      "not allowed inside a cte",
    );
  });

  it("rejects a CTE that contains an INSERT", () => {
    expectInvalid(
      "WITH bad AS (INSERT INTO public.foo VALUES (1) RETURNING *) SELECT * FROM bad",
      "not allowed inside a cte",
    );
  });

  it("rejects a CTE that contains an UPDATE", () => {
    expectInvalid(
      "WITH bad AS (UPDATE public.foo SET x = 1 RETURNING *) SELECT * FROM bad",
      "not allowed inside a cte",
    );
  });
});

// ---------------------------------------------------------------------------
// Parse errors
// ---------------------------------------------------------------------------

describe("validate() — parse errors", () => {
  it("rejects completely invalid SQL", () => {
    expectInvalid("NOT VALID SQL !!!", "parse error");
  });

  it("rejects an empty string", () => {
    expectInvalid("", "parse error");
  });
});
