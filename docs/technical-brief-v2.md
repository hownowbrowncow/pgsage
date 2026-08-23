# pgsage — v2 Technical Brief

Web UI for the pgsage SDK. v2 scope: Next.js app with streaming query results, four visualization layouts, and Mantine UI — served as a new `@pgsage/web` package in the monorepo.

---

## 1. Scope Decisions (locked)

| Decision | Choice |
|---|---|
| Package name | `@pgsage/web` (under `packages/web/`) |
| Framework | Next.js 15 (App Router) |
| UI library | Mantine v7 + CSS Modules for custom viz components |
| Fonts | Inter (body) + IBM Plex Mono (numeric/code) via Google Fonts |
| API transport | Server-Sent Events (SSE) — streaming status steps then final result |
| Visualization type selection | LLM decides — `displayHint` field added to planner structured output |
| Display hint values | `"big"` · `"statrow"` · `"bar"` · `"grouped"` · `"table"` (fallback) |
| SDK integration | Import `createAgent`, `createPool`, `createReadonlyPool`, `VoyageEmbeddingProvider` from `@pgsage/core`; singleton pool per Next.js process |
| Styling | CSS Modules for viz components; Mantine primitives for layout/controls |
| Build output | `.next/` (per-package turbo.json override) |

---

## 2. Design Reference

Design comp: `design/pgsage.dc.html`

Key design tokens:

| Token | Value |
|---|---|
| Background | `#F7F8FA` |
| Foreground | `#14161B` |
| Muted text | `#5B616E` |
| Border | `#E3E6EB` |
| Accent (blue) | `#2E5EAA` |
| Accent hover | `#264F91` |
| Accent (orange) | `#C97A3D` (grouped bar series 2) |
| Card background | `#FFFFFF` |
| Border radius | 12px (cards, input) · 8px (button) · 3px (bars) |

Animations:

- `ps-rise`: `opacity 0 → 1, translateY(10px → 0)` over 220ms — applied to each result card as it appears
- `ps-pulse`: `opacity 1 → 0.35 → 1` over 1.6s — applied to the active loading dot
- Input bar transitions from vertical center (`top: 50vh - 120px` spacer) to sticky top on first submit (480ms cubic-bezier)
- `prefers-reduced-motion` — all transitions disabled via media query

---

## 3. Architecture

```
Browser
  │
  ├── POST /api/query  { question, model?, topK?, rowLimit? }
  │         │
  │         │  Server-Sent Events stream
  │         │
  │         ├── event: status  { step: 0 | 1 | 2, label: string }
  │         │     (emitted ~3 times during SDK execution)
  │         │
  │         ├── event: result  QueryResponse (JSON)
  │         │     (emitted once on success)
  │         │
  │         └── event: error   { message: string }
  │               (emitted once on failure, then stream closes)
  │
  └── UI state machine
        loading=true  →  show LoadingIndicator (step dots)
        result arrives →  prepend ResultCard to list, loading=false
        error arrives  →  show inline error Alert, loading=false
```

### Singleton SDK instance

Next.js Route Handlers are long-lived server processes. The pool + agent are initialized once at module scope (lazy-initialized on first request, then reused). This avoids creating a new pg connection pool per request.

```
packages/web/src/lib/agent.ts
  └── singleton: { pool, readonlyPool, agent }
      initialized from process.env at first request
```

### SSE step simulation

The `@pgsage/core` orchestrator is currently a single-shot `agent.query()` call (no internal progress callbacks). Step status events are emitted as cosmetic timing markers:

| Event | When emitted |
|---|---|
| `status { step: 0, label: "Planning query…" }` | Immediately on request receipt |
| `status { step: 1, label: "Querying Census data…" }` | After ~400ms artificial delay |
| `status { step: 2, label: "Checking results…" }` | After SDK call resolves (before flushing result) |
| `result { ...QueryResponse }` | After step 2 |

If a future version of the SDK exposes progress callbacks, these can be swapped in with no frontend changes.

---

## 4. SDK Enhancement — `displayHint`

The planner's structured output Zod schema gains one new field. Claude picks the appropriate visualization based on the question and the result shape.

### Planner schema change (`packages/core/src/planner/index.ts`)

```typescript
const planResultSchema = z.object({
  sql: z.string(),
  assumptions: z.array(z.string()),
  displayHint: z
    .enum(["big", "statrow", "bar", "grouped", "table"])
    .describe(
      "Suggested UI layout. Use 'big' for a single scalar answer (e.g. one county's median income). " +
      "Use 'statrow' for 2-4 related metrics about the same subject (e.g. housing snapshot). " +
      "Use 'bar' for a ranked list of one metric across many geographies. " +
      "Use 'grouped' for two-series comparisons across geographies (e.g. 2020 vs 2024). " +
      "Use 'table' as the default fallback."
    ),
});
```

### `QueryResponse` change (`packages/core/src/orchestrator/index.ts`)

```typescript
export interface QueryResponse {
  answer: string;
  sql: string;
  assumptions: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  fields: string[];
  truncated: boolean;
  attempts: { sql: string; error: string }[];
  displayHint: "big" | "statrow" | "bar" | "grouped" | "table"; // NEW
}
```

`displayHint` is forwarded from `correction.plan.displayHint` in the orchestrator's return statement. The corrector passes `PlanResult` objects through opaquely, so no corrector changes are needed.

### Prompt update (`packages/core/src/planner/prompt.ts`)

The system prompt gains a `Display hint` section after the existing query rules, and each of the 5 existing few-shot examples gains a `displayHint` value so Claude has labeled examples.

---

## 5. Package Structure

```
packages/web/
  package.json              @pgsage/web, private, "type": "module"
  next.config.ts            transpilePackages: ["@pgsage/core"]
  tsconfig.json             extends ../../tsconfig.base.json
                            overrides: module=esnext, moduleResolution=bundler,
                            jsx=preserve, lib=[ES2022,dom,dom.iterable]
                            no declaration/declarationMap/verbatimModuleSyntax
  tsconfig.typecheck.json   extends tsconfig.json, noEmit, includes tests
  turbo.json                build.outputs: [".next/**", "!.next/cache/**"]
  postcss.config.mjs        Mantine PostCSS preset
  src/
    app/
      layout.tsx            MantineProvider + ColorSchemeScript + font vars
      page.tsx              root page — SearchBar + results list
      globals.css           CSS custom properties, keyframes, reset
      api/
        query/
          route.ts          SSE Route Handler
    components/
      SearchBar/
        SearchBar.tsx       sticky input + Run button
        SearchBar.module.css
      LoadingIndicator/
        LoadingIndicator.tsx  3 step dots + label
        LoadingIndicator.module.css
      ResultCard/
        ResultCard.tsx      question header + prose + viz + toggle buttons
        ResultCard.module.css
      BigNumber/
        BigNumber.tsx       single large value + MOE + label
        BigNumber.module.css
      StatRow/
        StatRow.tsx         flex row of 2-4 stat boxes
        StatRow.module.css
      BarChart/
        BarChart.tsx        horizontal bar chart
        BarChart.module.css
      GroupedBarChart/
        GroupedBarChart.tsx two-series horizontal bars + legend
        GroupedBarChart.module.css
      DataTable/
        DataTable.tsx       collapsible raw data table (Mantine Table)
        DataTable.module.css
      SqlPanel/
        SqlPanel.tsx        collapsible SQL <pre> block
        SqlPanel.module.css
    lib/
      agent.ts              singleton pool + createAgent instance
      sse.ts                SSE writer helper (text/event-stream encoding)
    hooks/
      useQuery.ts           SSE client hook — manages fetch, loading, results
    types/
      query.ts              QueryResponse re-export + frontend-only types
```

---

## 6. Component Specifications

### SearchBar

- Full-width input inside a rounded card (border-radius 12px, box-shadow `0 1px 3px rgba(20,22,27,0.06)`)
- Placeholder: "Which counties have the highest median household income?"
- "Run" button right-aligned inside the card, disabled + 50% opacity when loading
- `onKeyDown`: submit on Enter
- Sticky at `top: 0` after first submit; spacer above shrinks from `calc(50vh - 120px)` to `0px` with 480ms cubic-bezier transition
- Backdrop blur: `backdrop-filter: blur(8px)` with semi-transparent background

### LoadingIndicator

- 3 dots in a row (8px diameter circles)
  - Past steps: solid `#2E5EAA`
  - Active step: solid `#2E5EAA` + `ps-pulse` animation
  - Future steps: `#E3E6EB`
- Step label below dots: `"Planning query…"`, `"Querying Census data…"`, `"Checking results…"`
- Centered, 64px top padding

### ResultCard

- Appears with `ps-rise` animation (220ms ease-out)
- Question text: 13px, 500 weight, muted (`#5B616E`), shown above the prose
- Prose answer: 16.5px, 1.6 line height, max-width 640px
- Visualization area (one of: BigNumber, StatRow, BarChart, GroupedBarChart) rendered below prose
- Toggle buttons row: "Show query" / "Hide query" · "Show data table" / "Hide data table" (blue text, no border)
- SqlPanel + DataTable appear below toggle row when open
- Cards separated by `1px solid #E3E6EB` bottom border

### BigNumber

```
[IBM Plex Mono, 44px, 600]  $78,787   [15px, 400, muted]  ± $1,722
[13px, muted]  Median household income — Providence County, RI
```

### StatRow

Flex row, `gap: 40px`. Each stat:
```
[IBM Plex Mono, 26px, 600]  $343,100
[13px, muted]  Median home value
```

### BarChart

Grid layout: `170px label | flex bar + value`. For each row:
- Label: 12.5px, muted, right-aligned, `text-overflow: ellipsis`
- Bar: `height: 18px`, `background: #2E5EAA`, `border-radius: 3px`, width as `%` of max
- Value: IBM Plex Mono, 12px, muted, right of bar
- Optional "more note" below bars (e.g. "+3,134 more counties"), padded to align with bars

### GroupedBarChart

Legend row above bars (series 1 = `#2E5EAA`, series 2 = `#C97A3D`, 11×11px rounded squares).

Grid: `170px label | flex column [bar1, bar2]`. Each bar: `height: 13px`, respective series color.

### DataTable

Mantine `Table` inside a `border: 1px solid #E3E6EB; border-radius: 12px` container:
- Header: 12px, 600 weight, muted, `padding: 10px 14px`
- Cells: 12.5px, IBM Plex Mono, `padding: 9px 14px`
- Columns: `repeat(N, 1fr)` where N = `fields.length`

### SqlPanel

`<pre>` inside white card with border: `background: #FFFFFF; border: 1px solid #E3E6EB; border-radius: 12px; padding: 16px 18px`.  
Font: IBM Plex Mono, 13px, 1.55 line height. Horizontal scroll with `white-space: pre-wrap`.

---

## 7. API Route Specification

**Endpoint:** `POST /api/query`

**Request body:**
```typescript
{
  question: string;     // required
  model?: string;       // default: "anthropic/claude-sonnet-4-6"
  topK?: number;        // default: 10
  rowLimit?: number;    // default: 500
}
```

**Response:** `Content-Type: text/event-stream`

**Event types:**
```
event: status
data: {"step": 0, "label": "Planning query…"}

event: status
data: {"step": 1, "label": "Querying Census data…"}

event: status
data: {"step": 2, "label": "Checking results…"}

event: result
data: { ...QueryResponse }

event: error
data: {"message": "Human-readable error description"}
```

Stream closes after `result` or `error`.

---

## 8. `useQuery` Hook

```typescript
type QueryState = {
  loading: boolean;
  step: 0 | 1 | 2;
  results: QueryResult[];          // newest first
  error: string | null;
};

type QueryResult = QueryResponse & {
  id: number;                      // Date.now() at arrival
  question: string;                // original user question
  sqlOpen: boolean;                // toggle state
  tableOpen: boolean;              // toggle state
};

function useQuery(): {
  state: QueryState;
  submit: (question: string, opts?: QueryOptions) => void;
  toggle: (id: number, key: "sqlOpen" | "tableOpen") => void;
};
```

`submit` opens a `fetch` with `ReadableStream` body and reads SSE events line-by-line. On `status` events it updates `step`. On `result` it prepends to `results` and clears `loading`. On `error` it sets `error` and clears `loading`. Any in-flight request is aborted before starting a new one.

---

## 9. monorepo Integration

### `turbo.json` (root) — no changes needed

The root config's `build.outputs: ["dist/**"]` applies to other packages. The web package overrides it via `packages/web/turbo.json`.

### Root `package.json` — new scripts

```json
"dev:web":   "turbo run dev --filter=@pgsage/web",
"build:web": "turbo run build --filter=@pgsage/web"
```

### `.gitignore` additions

```
.next/
out/
```

### `.prettierignore` additions

```
.next
out
```

### ESLint — no changes needed

The root `eslint.config.mjs` already picks up `packages/*/tsconfig.typecheck.json` via glob, so `packages/web/tsconfig.typecheck.json` is included automatically.

### `pnpm-workspace.yaml` — no changes needed

`packages/*` glob already covers `packages/web/`.

---

## 10. Environment Variables

The web app reads the same env vars as the CLI. In development, `.env` at the repo root is loaded via Next.js's built-in `.env` support (Next.js walks up from `packages/web/` to the root and finds `.env`).

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Read-write pool (retrieval, EXPLAIN) |
| `DATABASE_READONLY_URL` | Yes | Read-only pool (query execution) |
| `ANTHROPIC_API_KEY` | Yes | Claude planner |
| `VOYAGE_API_KEY` | Yes | Voyage AI embeddings |

All are server-only — never exposed to the browser (not prefixed with `NEXT_PUBLIC_`).

---

## 11. Implementation Phases

| Phase | Work | Packages touched |
|---|---|---|
| 1 | Infra: gitignore, prettierignore, root scripts | root |
| 2 | SDK: `displayHint` field — planner schema, prompt, orchestrator, tests | `@pgsage/core` |
| 3 | Scaffold `packages/web` — package.json, tsconfigs, turbo.json, next.config.ts | `@pgsage/web` |
| 4 | API route — SSE Route Handler + singleton agent lib | `@pgsage/web` |
| 5 | Layout + SearchBar + LoadingIndicator | `@pgsage/web` |
| 6 | Visualization components — BigNumber, StatRow, BarChart, GroupedBarChart | `@pgsage/web` |
| 7 | ResultCard — wires viz selection, toggle buttons, SqlPanel, DataTable | `@pgsage/web` |
| 8 | `useQuery` hook + wire up page | `@pgsage/web` |
| 9 | Polish: animations, reduced-motion, error states, build + lint + typecheck | `@pgsage/web` |
