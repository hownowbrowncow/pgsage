# pgsage — UI Design Brief

**Purpose of this document:** handoff brief for generating a front-end prototype of the pgsage query interface. Covers user flow, interaction/motion spec, visual design system, component behavior, and data visualization rules. Written to be parsed directly by an AI code-generation tool.

---

## 1. Product Context

pgsage is a schema-aware SQL agent. A person asks a natural-language question about U.S. Census ACS data (income, housing, employment, demographics by state/county), and the agent plans, validates, and executes a SQL query, then returns a natural-language explanation plus a data visualization. This brief covers only the **front-end query interface** — not the agent backend.

**Design intent:** quiet, precise, trustworthy. This is a tool for looking at government statistical data — the interface should feel like a well-made instrument, not a chatbot skin and not a marketing page. Confidence through restraint, not decoration.

---

## 2. User Flow & States

There are exactly three states, and the transitions between them are the core interaction design of this product.

### State 1 — Empty
- A single input card, centered both horizontally and vertically in the viewport.
- No nav bar, no sidebar, no header chrome. The card is the entire interface.
- Card contains: a text input (placeholder text posing an example question) and a submit affordance.
- This is the cold-open state — it should feel deliberate and uncluttered, not "empty" in a sad sense. Treat it as an invitation, not a blank page.

### State 2 — Transition / Loading
- On submit, the input card animates from its centered position to a **docked position at the top of the viewport**. This dock position is permanent for the remainder of the session — every subsequent prompt is entered from here.
- Once docked, a centered loading state appears in the space below it.
- Loading state should communicate that real work is happening (plan → validate → execute → self-correct is a multi-second process, not an instant response) without being a generic spinner. Consider a subtle staged/pulsing indicator rather than an indeterminate spinner.

### State 3 — Result (stacking)
- Below the docked input, query+response pairs stack in **reverse-chronological order**: the newest result appears immediately below the input, pushing earlier results further down the page.
- Each result pair contains:
  1. The original question the user asked (small, as a label/header for this result block)
  2. A natural-language explanation of the answer (prose, 1–3 sentences typically)
  3. A data visualization of the result set (see Section 5 for chart-type rules)
  4. A collapsed, expandable "Show query" control that reveals the generated SQL when clicked (monospace, syntax-highlighted if feasible)
- Submitting a new prompt from the docked input adds a new result block at the top of the stack and triggers the loading state for that new block only — existing results remain visible and undisturbed below.
- Each result block manages its own "Show query" expand/collapse state independently.

---

## 3. Motion Spec

Motion here is functional, not decorative — it exists to preserve spatial continuity so the user never loses track of "where the input went."

- **Dock transition:** the input card's move from center → top should be a single continuous, eased motion (not a fade-out/fade-in swap). The card should feel like it *slides and settles*, ideally with a slight ease-out so it doesn't feel mechanical. Target ~400–500ms.
- **New result entry:** each new result block should enter with a subtle rise/fade (translate up ~8–12px + opacity in), fast (~200ms) — enough to draw the eye without feeling bouncy.
- **Loading state:** if using a pulse/stagger animation, keep it slow and quiet (this is a waiting state, not a celebration).
- **Respect `prefers-reduced-motion`:** all transitions above should collapse to simple opacity crossfades or instant state changes when reduced motion is requested.
- No animation beyond the above. No hover-triggered decorative motion, no parallax, no gradient shimmer. This product's motion budget is spent entirely on the dock transition — that is the signature interaction.

---

## 4. Visual Design System

### Rationale
Avoid the generic "AI product" visual defaults (warm cream + terracotta; near-black + neon accent; broadsheet hairlines). Instead, ground the palette and type in the subject matter: civic/statistical data, precision, legibility of numbers. The reference feeling is a well-designed statistical report or data desk tool — calm, cool-toned, numerically confident.

### Color
| Token | Hex | Use |
|---|---|---|
| `bg` | `#F7F8FA` | Page background — cool off-white, not warm cream |
| `surface` | `#FFFFFF` | Card/panel backgrounds |
| `ink` | `#14161B` | Primary text |
| `ink-muted` | `#5B616E` | Secondary text, labels, captions |
| `line` | `#E3E6EB` | Hairline borders, dividers |
| `accent` | `#2E5EAA` | Primary accent — a precise, cartographic blue (nods to statistical maps/charts, not a generic brand purple) |
| `accent-soft` | `#EAF0FB` | Accent backgrounds (chart fills, subtle highlights) |
| `data-secondary` | `#C97A3D` | Secondary chart series color — muted clay/amber, used sparingly for comparison series only |

Do not introduce additional accent colors beyond these without reason. Charts needing more than two series should use tints/shades of `accent` rather than new hues.

### Typography
- **UI/body face:** a clean, high-legibility grotesque sans (e.g. Inter, Söhne, or system-ui equivalent). Used for all interface chrome, labels, and prose explanations.
- **Numeric/data face:** a monospace with strong tabular figures (e.g. IBM Plex Mono or JetBrains Mono) — used for the generated SQL, and for any raw numeric values shown in tables (e.g. exact estimates, margins of error). This is a deliberate choice: numbers in a statistical tool should feel measured, not styled.
- **Scale:** keep it restrained — this is a utility interface, not an editorial page. Roughly: 
  - Question label: 13–14px, `ink-muted`, medium weight
  - Prose explanation: 16–17px, `ink`, regular weight, generous line-height (1.6)
  - Chart labels/axis text: 12–13px, `ink-muted`
  - SQL (monospace): 13px

### Layout
- Single-column, centered content, max-width ~720–840px for the input/result stack (this is a reading-width tool, not a dashboard sprawl).
- Docked input: full-width of that same content column, fixed/sticky to top with a subtle bottom border or shadow to separate it from scrolling content beneath.
- Generous vertical rhythm between result blocks (treat each as a distinct "card" of thought, not a dense chat log) — but avoid heavy card borders/shadows; a hairline divider (`line` token) or whitespace alone is likely sufficient. Default to whitespace-based separation over boxed cards unless it reads as visually ambiguous in testing.
- Border radius: moderate, consistent (e.g. 12px on cards/inputs) — soft enough to feel calm, not so round it reads playful.

### Signature Element
The dock transition (Section 3) *is* the signature moment of this design — the one thing a user will remember. Everything else in the visual system should be quiet enough that this transition reads clearly against a calm backdrop. Resist the urge to add additional flourish elsewhere; the restraint is what makes the transition land.

---

## 5. Data Visualization Rules

Chart type is chosen **rule-based on result shape**, not by LLM/agent decision. Implement as a simple classifier over the query result set:

| Result shape | Visualization |
|---|---|
| Single row, single numeric value | Large stat display — big number + label, optionally with the geography name (e.g. "Providence County, RI") |
| Single row, multiple numeric columns | Small horizontal stat row (2–4 stats side by side) |
| Multiple rows, one dimension + one metric (ranking/comparison) | Horizontal bar chart, sorted by value; cap displayed bars at ~15 with a "+N more" note if the result set is larger |
| Multiple rows, one dimension + two metrics (comparison across two variables) | Grouped/dual bar chart using `accent` + `data-secondary` |
| Geographic result (state/county-level with a clear geographic dimension) | Bar chart is the v1 default (map visualization is a reasonable v1.1 enhancement, not required now) |
| Result includes margin of error alongside estimate | Show as an error bar or a muted secondary label ("± 1,240"), not a separate chart |

Every chart is paired with the prose explanation above it — the chart supplements the sentence, it doesn't replace it. Always show a data table toggle as a fallback view for accessibility and precision (someone may want exact values, not just the visual).

---

## 6. Content & Copy Voice

- Plain, direct, sentence case. No exclamation points, no chatbot filler ("Great question!").
- The prose explanation answers the question directly in the first sentence, then adds context if useful. E.g.: "Providence County's median household income is $68,400. That's slightly below the Rhode Island state median of $74,489."
- Loading state copy (if any text is shown): describe what's actually happening in plain terms if it's a multi-second wait — e.g. "Querying Census data…" rather than a generic "Loading…" — but don't over-narrate internal agent steps (no "Validating SQL AST…" exposed to end users).
- Empty-state placeholder text in the input should be a real example question, not generic instructional copy — e.g. "Which counties have the highest median household income?" rather than "Ask a question about Census data."
- Errors (query fails, no data found) speak plainly about what happened and don't apologize: "No counties matched that criteria — try widening the population threshold."

---

## 7. Component Inventory (for implementation)

1. **QueryInput** — text input + submit control. Two positional states (centered, docked) driven by a single boolean/state flag; the visual transition between them is the animated dock transition.
2. **LoadingIndicator** — appears below the docked input during a pending query.
3. **ResultBlock** — one query+response unit: question label, prose answer, visualization component, expandable SQL viewer, data table fallback toggle.
4. **Visualization** — polymorphic component that renders one of: BigStat, StatRow, BarChart, GroupedBarChart, based on the rule table in Section 5.
5. **ResultStack** — container managing the ordered list of ResultBlocks, newest-first.

---

## 8. Technical Notes for Prototype Generation

- Build as a single-page React prototype (functional components, hooks for state).
- Mock the backend: stub a function that takes a question string and returns a fake delayed response (question, prose answer, structured result rows, SQL string) after ~1.5–2.5s, to simulate the agent latency and let the full flow (dock transition → loading → result render) be demoed without a live backend.
- Include 3–4 varied mock responses covering different result shapes from Section 5's table, so the polymorphic visualization logic is actually exercised in the prototype.
- Charting: any lightweight chart library is fine for the prototype (e.g. Recharts) — bar chart and big-stat display are the only two that need to work convincingly for v1.
- Accessibility floor: visible keyboard focus states throughout, `prefers-reduced-motion` respected per Section 3, sufficient color contrast on all text (verify `ink-muted` on `bg` meets at least WCAG AA for body text size).
