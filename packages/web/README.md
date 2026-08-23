# @pgsage/web

Next.js web UI for pgsage. Ask questions about Census ACS data and explore results through data visualizations — powered by SSE streaming and the `@pgsage/core` SDK.

<!-- TODO: screenshot — empty state showing animated label, typing placeholder, and example question chips -->

---

## Running

```sh
# Development (http://localhost:3000)
pnpm dev:web

# Production build
pnpm build:web
```

Requires a symlink from `packages/web/.env` to the root `.env`:

```sh
ln -s ../../.env packages/web/.env
```

---

## Architecture

- **API route** (`/api/query`) — POST handler that calls `agent.query()` with an `onProgress` callback and streams responses as [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events)
- **Singleton agent** — `src/lib/agent.ts` creates pg pools + embedder + `createAgent()` once, stored on `globalThis` to survive Next.js HMR in dev
- **SSE hook** — `useQuery` reads the event stream, tracks pipeline step + elapsed time, manages abort on re-submit, and applies a 65s client-side timeout
- **Transform layer** — `src/lib/transform.ts` maps raw `QueryResponse` rows to typed viz props using column heuristics (`findLabelField`, `findNumericFields`, `formatValue`)

### Pipeline progress steps

The loading indicator reflects real SDK pipeline stages via `onProgress`:

| Step | Label |
|------|-------|
| 0 | Searching schema… |
| 1 | Generating SQL… |
| 2 | Validating & executing… |
| 3 | Correcting query… _(only on retry)_ |
| 4 | Summarizing results… |

---

## Components

| Component | Description |
|-----------|-------------|
| `SearchBar` | Sticky input card with animated label, typing placeholder ghost text, and example question chips |
| `LoadingIndicator` | 5-dot progress indicator with step label and elapsed time |
| `ResultCard` | Orchestrates a single result: prose answer → visualization → assumptions → SQL/table toggles |
| `BigNumber` | Single scalar value (44px mono) with margin of error and label |
| `StatRow` | 2–4 related metrics in a flex row |
| `BarChart` | Horizontal bars normalized to max value, capped at 10 with "+N more" note |
| `GroupedBarChart` | Two-series comparison bars with a legend |

<!-- TODO: screenshot — BigNumber result (e.g. "Which county in RI has the highest median income?") -->
<!-- TODO: screenshot — BarChart result (e.g. "Top 10 counties by poverty rate") -->

---

## Visualization dispatch

The planner returns a `displayHint` field that drives which component renders:

| `displayHint` | Component | When used |
|---------------|-----------|-----------|
| `"big"` | `BigNumber` | Single scalar answer |
| `"statrow"` | `StatRow` | 2–4 metrics about one subject |
| `"bar"` | `BarChart` | Ranked list of one metric |
| `"grouped"` | `GroupedBarChart` | Two-series comparison |
| `"table"` | _(toggle only)_ | General tabular fallback |

---

## Environment Variables

All server-only — never exposed to the browser (no `NEXT_PUBLIC_` prefix).

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Read-write pool (retrieval, EXPLAIN) |
| `DATABASE_READONLY_URL` | Yes | Read-only pool (query execution) |
| `ANTHROPIC_API_KEY` | Yes | Claude planner + explainer |
| `VOYAGE_API_KEY` | Yes | Voyage AI embeddings |

---

## Design References

- [`docs/technical-brief-v2.md`](../../docs/technical-brief-v2.md) — full component specifications, API spec, and implementation phases
- [`design/pgsage.dc.html`](../../design/pgsage.dc.html) — visual design comp with all 4 viz types and interaction states
