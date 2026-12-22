# Change map

The Change map lets the reviewer see what the PR does to data, validations, and system communication without opening the diff. It is required, not decorative: every surface the diff touches gets its artifact, or the body says why that surface is N/A.

Build every artifact from the code you read (entry function, branch, store, external call) and name the real functions, tables, queues, and services. A diagram explains, it does not prove: execution proof stays in Evidence.

## Size budget

The reviewer reads the Change map in about one screen. Each fact appears **once**: what the comparison image shows is not repeated in a diagram, a second table, or prose. Extra screenshots, logs and long evidence go inside `<details>`.

## Surfaces and required artifacts

| The diff touches | Required artifact |
|---|---|
| Flow that changes: handler, use case, job, consumer, robot step, validation, rule, retry, timeout, persisted data | **Cards image** (`../scripts/comparacao.py` with `etapas`): one card per step in order, each with its state badge and written ANTES and DEPOIS. |
| Failure the operation or user can now hit | **Short table**: When it stops · What they read. Only new or changed failures. |
| A new system or call, or a changed order between systems | **Connections image** (`../scripts/comparacao.py` with `antes`/`depois`, drawn by archify): the systems involved, with timeout and failure behavior in one sentence below. Otherwise one sentence: no new system is called. |
| Contract: API route, payload, event, schema, CLI flags, config keys | **Before/after of the contract** as a `diff` block, plus the migration. |
| UI | **Screenshot before and after** of the same screen and state; a short recording when the change is an interaction. |
| Refactor that keeps behavior | **Call-tree or file-tree `diff`** (`../../show-me/references/visual-selection.md`) and the test that proves behavior held. |
| Docs, comments, typo, rename, formatting, lint, CI config, dependency bump with no runtime change | `N/A: <reason>` in one line. |

## Comparison image

Both images carry the same legend at the top (NOVO, MUDOU, SAIU, IGUAL) and spell out ANTES and DEPOIS, so the reader never infers the state from colour alone. Write the data next to the body draft and render it:

```sh
python3 <skill-dir>/scripts/comparacao.py antes-depois.json antes-depois.png
```

Cards need `rsvg-convert`; connections need `node` and `google-chrome-stable`.

**Cards**, for steps and rules:

```json
{
  "titulo": "Emissão, etapa por etapa",
  "etapas": [
    {"etapa": "Login", "tipo": "igual"},
    {"etapa": "Região", "depois": "busca a região em 10 s", "tipo": "novo"},
    {"etapa": "Prazo", "antes": "5 s", "depois": "10 s", "tipo": "mudou"},
    {"etapa": "Checagem de CPF", "antes": "barrava o envio", "tipo": "saiu"}
  ]
}
```

Step names fit in about 18 characters and each side in one short sentence, in the reader's language. Keep `igual` cards only where they locate the change in the flow.

**Connections**, for systems and calls: `antes` and `depois` are archify architecture snapshots with only `components` and `connections`.

```json
{
  "titulo": "Cupom no pedido",
  "antes": {
    "components": [
      {"id": "loja", "type": "frontend", "label": "Loja", "sublabel": "só os itens", "pos": [40, 60], "size": [250, 76]},
      {"id": "api", "type": "backend", "label": "API de pedidos", "sublabel": "soma os itens", "pos": [400, 60], "size": [250, 76]}
    ],
    "connections": [{"id": "loja-api", "from": "loja", "to": "api", "label": "pedido"}]
  },
  "depois": {
    "components": [
      {"id": "loja", "type": "frontend", "label": "Loja", "sublabel": "itens e cupom", "pos": [40, 60], "size": [250, 76]},
      {"id": "api", "type": "backend", "label": "API de pedidos", "sublabel": "soma e desconta", "pos": [400, 60], "size": [250, 76]},
      {"id": "cupons", "type": "backend", "label": "Cupons", "sublabel": "valida o código", "pos": [760, 60], "size": [250, 76]}
    ],
    "connections": [
      {"id": "loja-api", "from": "loja", "to": "api", "label": "pedido"},
      {"id": "api-cupons", "from": "api", "to": "cupons", "label": "consulta"}
    ]
  }
}
```

Keep the same `id`, `pos` and `size` for whatever exists on both sides; the state comes from the comparison, and a different `sublabel` becomes ANTES and DEPOIS inside the box. Leave 360 px between columns and 200 px between rows. When archify rejects a label, apply the `labelAt` it suggests.

Reference the PNG in the body with a path relative to the body file and publish it with `--attach './antes-depois.png#<alt>'`. Open the PNG and read it before publishing.

## Mermaid

Only for what neither image can express (message order, a real branch). One diagram per PR, at most 8 nodes, never a "before" and "after" pair.

**GitHub theme:** Mermaid text follows the reader's light or dark theme, so a fixed light background can hide it. Mark the delta with text in the label (`NOVO`, `ALTERADO`, `REMOVIDO`), `Note over`, or `alt`/`opt` descriptions. Leave `rect` out of `sequenceDiagram`, because it cannot set the text colour, and pair every flowchart `fill` with `color:#000`. `preview.py` renders each block in both themes and warns about `rect` and about `fill` without `color`.

Mermaid that renders on the first try:

- Mermaid's own shape syntax is fine: `DB[("orders")]` (store), `C{"region empty?"}` (decision), `S(["start"])`. The rules below apply to the text inside the shape.
- `flowchart LR` for a straight path, `flowchart TD` with branches; every label in double quotes; edge labels as `-->|"label"|`.
- In `sequenceDiagram`, mark new or changed calls with `Note over` text or `alt`/`opt` labels.

## Render check

Before publishing, run `python3 <skill-dir>/scripts/preview.py <repo>/.scratch/pr-description/body.md`. It writes `body.html` with every Mermaid block in the light and dark themes and exits with code 2 on `AVISO DE CONTRASTE`. Open the page (T3 `html_preview` with the path, or `xdg-open`) and fix every `MERMAID ERROR`, every `AVISO DE CONTRASTE` and any diagram that is unreadable or longer than the screen. When the harness can show HTML, show the rendered page to the operator with the draft.

## Self-check

Before the draft is reported as done, list the surfaces the diff touches (from `git diff --stat` and the changed functions) and confirm each one has its artifact or an `N/A: <reason>`. A missing artifact is a draft defect, fixed before publish.
