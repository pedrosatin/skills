# Change map

The Change map lets the reviewer see what the PR does to data, validations, and system communication without opening the diff. It is required, not decorative: every surface the diff touches gets its artifact, or the body says why that surface is N/A.

Build every artifact from the code you read (entry function, branch, store, external call) and name the real functions, tables, queues, and services. A diagram explains, it does not prove: execution proof stays in Evidence.

## Surfaces and required artifacts

| The diff touches | Required artifact |
|---|---|
| Backend flow: handler, use case, job, consumer, robot step | **Data flow, before and after.** Where the data comes from, which steps it passes, where it is written, where it stops or fails. Mark what was added, removed, or changed. |
| Validation, guard, auth, permission, business rule, retry, timeout | **Rule table**: Rule · Before · After · What happens when it fails. One row per rule added, removed, or changed. A removed validation is always its own row. |
| Communication between systems: HTTP, queue, event, Lambda, another service's DB, env vars, secrets | **Sequence diagram of the new path**, with the changed calls highlighted and each call's timeout and failure behavior. |
| Contract: API route, payload, event, schema, CLI flags, config keys | **Before/after of the contract** (`diff` or two JSON/schema blocks) and the migration. |
| Persisted data: tables, columns, documents, cache keys | **What is written, before and after**: store, field, when, by whom. |
| UI | **Screenshot before and after** of the same screen and state; a short recording when the change is an interaction. The same captures serve Evidence: attach once and reference the GitHub asset in both places, never a local path. |
| Refactor that moves code but keeps behavior | **Call-tree or file-tree `diff`** (`../../show-me/references/visual-selection.md`) showing who now owns what, plus the test that proves behavior held. |
| Docs, comments, typo, rename, formatting, lint, CI config, dependency bump with no runtime change | Write `N/A: <reason>` in one line, for example `N/A: rename only, no runtime change`. |

A PR touching several surfaces carries several artifacts. Order them as the data travels: entry → rules → systems → storage → UI.

## Format

GitHub renders Mermaid in PR bodies, so the Change map uses Mermaid there. The terminal note in `../../show-me/references/visual-selection.md` (raw Mermaid does not render in a CLI) does not apply to the PR body. When showing the draft in a terminal, render it or show the Unicode version from `visual-selection.md`.

Mermaid that renders on the first try:

- Mermaid's own shape syntax is fine: `DB[("orders")]` (store), `C{"region empty?"}` (decision), `S(["start"])`. The rules below apply to the text inside the shape.
- `flowchart LR` for a straight path; `flowchart TD` as soon as there are decisions or branches (LR with branches shrinks to unreadable on GitHub); node ids alphanumeric (`A1`, `fillInfo`); every label in double quotes: `A1["fillOrderInformation"]`.
- Parentheses, brackets, `#`, and `;` only inside the quoted label or as shape delimiters. Edge labels go as `-->|"label"|`.
- At most ~15 nodes per diagram. Larger flows split into one diagram per stage.
- Mark the delta with classes, and add the legend line under the diagram:

```text
classDef added fill:#d4f8d4,stroke:#1a7f37,color:#000
classDef removed fill:#ffd7d5,stroke:#cf222e,color:#000,stroke-dasharray:4 3
classDef changed fill:#fff4c2,stroke:#9a6700,color:#000
```

- In `sequenceDiagram`, highlight the new or changed calls with `rect rgb(212,248,212)` … `end`, and put timeout and fallback in `Note over`.

## Templates

### Data flow, before and after

Two diagrams side by side in the same section ("Before", "After") when the shape changes. One diagram with `added`/`removed`/`changed` classes when the shape stays and only steps change.

````markdown
**Before**

```mermaid
flowchart LR
  UI["Admin screen: change provider"] --> H["PATCH /orders/:id"]
  H --> U["updateOrder"]
  U --> DB[("orders: provider")]
```

**After**

```mermaid
flowchart TD
  UI["Admin screen: change provider"] --> H["PATCH /orders/:id"]
  H --> U["updateOrder"]
  U --> C{"provider changed and region empty?"}
  C -->|"yes"| G["RegionService.lookup, 10 s budget"]
  G -->|"ok"| DB[("orders: provider, region")]
  G -->|"error"| L["log and continue, 200"]
  C -->|"no"| DB
  class C,G,L added
```

🟩 added · 🟥 removed · 🟨 changed
````

### Rule table

```markdown
| Rule | Before | After | When it fails |
|---|---|---|---|
| Region lookup budget | 5 s | 10 s | order saved without region, logged |
| Admin token on `/brokers` | not checked | required | 401, nothing written |
| CPF format check | blocked the request | **removed**, the upstream API validates | upstream 422 surfaces to the user |
```

### Sequence of the new path

````markdown
```mermaid
sequenceDiagram
  participant API as orders-api
  participant GW as region-gateway
  participant DB as orders DB
  API->>DB: read order
  rect rgb(212,248,212)
    API->>GW: GET /account-regions
    Note over API,GW: 10 s budget, no retry
    GW-->>API: region SP
  end
  API->>DB: write region
```
````

### Contract

````markdown
```diff
 POST /dispatch
 {
   "orderId": "uuid",
-  "region": "string?"
+  "region": "SP" | "DF",
+  "regionSource": "SUPERVISOR" | "DEFAULT" | "MANUAL"
 }
```
Migration: callers that omit `regionSource` get `MANUAL` until <date>.
````

## Render check

Before publish, render the draft: `python3 <skill-dir>/scripts/preview.py <repo>/.scratch/pr-description/body.md` writes `body.html` with every Mermaid block rendered offline. Open it (T3 `html_preview` with the path, or `xdg-open`) and fix any `MERMAID ERROR` or diagram too small to read. When the harness can show HTML, show the operator the rendered page along with the draft.

## Self-check

Before the draft is reported as done, list the surfaces the diff touches (from `git diff --stat` and the changed functions) and confirm each one has its artifact or an `N/A: <reason>`. A missing artifact is a draft defect, fixed before publish.
