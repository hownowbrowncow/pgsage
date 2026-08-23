# @pgsage/cli

Command-line interface for pgsage. Wraps `@pgsage/core` and formats results for terminal output.

---

## Usage

```sh
pgsage query <question> [options]
```

### Options

| Flag | Description | Default |
|------|-------------|---------|
| `--json` | Output the full response as JSON | — |
| `--sql` | Output only the generated SQL | — |
| `--raw` | Output result rows as a JSON array | — |
| `--model <m>` | Planner/explainer model | `anthropic/claude-sonnet-4-6` |
| `--top-k <n>` | Schema chunks to retrieve | `10` |
| `--row-limit <n>` | Maximum rows to return | `500` |
| `-v, --version` | Show version | — |
| `-h, --help` | Show help | — |

---

## Examples

```sh
# Simple lookup — default table output
pgsage query "What is the median household income in Providence County, RI?"

# Ranking
pgsage query "Top 10 counties by total population"

# Cross-category filter
pgsage query "Counties with median income above \$100k and homeownership below 60%"

# Ambiguous question — surfaces planner assumptions
pgsage query "Where do rich people live?"

# Pipe SQL to psql
pgsage query "Top 5 states by Gini index" --sql | psql $DATABASE_URL

# Parse rows with jq
pgsage query "Median rent in California counties" --raw | jq '.[0]'

# Full structured response
pgsage query "Which state has the lowest poverty rate?" --json | jq '.answer'
```

---

## Output Formats

| Flag | What you get |
|------|-------------|
| _(default)_ | Coloured table with answer, assumptions, SQL, and row data |
| `--json` | Complete `QueryResponse` as pretty-printed JSON |
| `--sql` | Just the generated SQL — pipe-friendly |
| `--raw` | Result rows as a JSON array — jq-friendly |

---

## Environment

Reads from `.env` at the repo root via `--env-file=../../.env` (set in the binary wrapper). Required variables:

```sh
DATABASE_URL=postgres://...
DATABASE_READONLY_URL=postgres://...
ANTHROPIC_API_KEY=sk-ant-...
VOYAGE_API_KEY=pa-...
```

---

## Testing

```sh
pnpm --filter @pgsage/cli test
```

16 unit tests covering all four formatters (`formatTable`, `formatJson`, `formatSql`, `formatRaw`).
