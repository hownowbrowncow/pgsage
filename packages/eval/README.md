# @pgsage/eval

30-question evaluation harness for pgsage. Runs a benchmark suite against the Census ACS schema and grades results for SQL correctness, execution success, and assumption accuracy.

---

## Running

```sh
pnpm eval
```

Requires a running Postgres instance with Census ACS data loaded (see root quickstart) and API keys in `.env`.

---

## Baseline Results

Results against `anthropic/claude-sonnet-4-6` after prompt tuning:

| Metric | Score |
|--------|-------|
| Execution success | 100% (30/30) |
| Result correctness | 93.3% (28/30) |
| Assumption accuracy | 100% (6/6 ambiguous) |
| Self-correction recovery | 100% |
| Avg query duration | ~6.4s |

---

## Question Categories

The 30 questions span all 8 Census ACS variable categories and four question types:

| Category | Description |
|----------|-------------|
| `simple` | Single variable lookup, named geography |
| `ranking` | Top-N across geographies |
| `cross_category` | Combines variables or categories, often as computed rates |
| `ambiguous` | Requires interpretive assumptions |

Variable categories covered: `income`, `poverty`, `housing`, `employment`, `demographics`, `education`, `transportation`, `health_insurance`.

---

## Adding Questions

Questions are defined in `src/questions.ts` as an array of `EvalQuestion` objects:

```ts
interface EvalQuestion {
  id: string;                         // unique slug, e.g. "simple-01"
  question: string;                   // the natural-language question
  category: "simple" | "ranking" | "cross_category" | "ambiguous";
  variableCategories: string[];       // expected ACS categories involved
  validation: {
    type: "sql_executes" | "row_count" | "contains_value" | "spot_check" | "assumptions_present" | "compound";
    // ... type-specific fields
  };
}
```

The `grader.ts` module scores each response against the validation spec and returns a `GradeResult` with a status (`pass`, `fail` or `error`) and details.

---

## Testing

```sh
pnpm --filter @pgsage/eval test
```

42 unit tests covering the grader logic — no DB or API calls required.
