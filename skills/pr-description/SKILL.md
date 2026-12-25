---
name: pr-description
description: "Draft a local PR body from the diff and observed validation, or create/edit the remote PR with evidence attachments. Use when writing or updating a PR description, opening a PR, or editing PR #N via '/pr-description', 'escreve a descrição da PR', 'abre a PR', 'cria a PR', or 'edita o body da #N'. Every body carries a Change map (before/after image with legend, new failure messages, system calls, UI before/after). Organizes and publishes evidence; does not run product verification or merge."
---

# pr-description

Turn the current diff and **observed** validation into a PR description. In `draft` mode, write a local body file. In `publish` mode, create or edit the remote PR (with optional `--attach` media).

This skill does not run UI/API/CLI verification, merge, or replace `publication-hygiene`. The caller supplies what was actually run.

## Modes

Infer from the operator's wording. Bare `/pr-description` with no publish verb and no PR number/URL defaults to **draft**.

| Mode | Triggers | Effect |
|---|---|---|
| `draft` | "escreve/atualiza a descrição", "atualiza o body local", review prep in `pr-loop`, bare `/pr-description` | Write or refresh a local body file only |
| `publish` | "abre/cria a PR", "edita/atualiza a PR #N", `pr-loop` publish phase | Hygiene preflight, then `gh-axi pr create` or `pr edit`, with attaches as needed |

"Write a description" must not open a PR. "Open/update the PR" must publish.

## Draft

1. Read the repo PR template (for example `.github/PULL_REQUEST_TEMPLATE.md`) and language conventions. Map onto the template when present.
2. Collect the diff (`git diff <base>...<head>`), commits, and **observed** checks from the caller (commands, exits, notes, temp media paths). Do not invent results. On a refresh, write from the current full diff and describe the PR as it now stands; review rounds and the order of fixes stay out of the body.
3. Write the body to `<repo>/.scratch/pr-description/body.md` on the checkout that owns the branch diff (often a feature worktree). This path is ephemeral draft material, not the issue tracker — specs and tickets stay on the primary worktree per `docs/agents/issue-tracker.md`. Do not commit this file.
4. Apply `../unslop-br/SKILL.md` for PT-BR prose, or `../humanizer/SKILL.md` for English. Keep code identifiers and quoted material intact. Follow `../publication-hygiene/SKILL.md` for provenance in the body.
5. Run the Change map self-check in [`references/change-map.md`](references/change-map.md): every surface the diff touches has its artifact or `N/A: <reason>`. Render the draft with `python3 <skill-dir>/scripts/preview.py <body.md>` (`<skill-dir>` is this skill's folder, not the product repo). Fix every `MERMAID ERROR` and `AVISO DE CONTRASTE` it reports.
6. Report the body path, the surfaces covered by the Change map, and which Evidence claims are observed vs planned vs N/A.

## Publish

1. Ensure a current draft body exists (run draft first if missing or stale vs the final diff).
2. Run `../publication-hygiene/SKILL.md` on the body, title, and diff. Fix findings before calling GitHub. Do not publish a body whose Change map misses a touched surface without `N/A: <reason>`, or that claims a UI change without before and after captures ready to attach. Publish only a body that `preview.py` renders without `MERMAID ERROR` or `AVISO DE CONTRASTE`.
3. Caller must have pushed the branch when creating a new PR.
4. Resolve the target PR:
   - If the operator named `#N` or a URL, fetch it with `gh-axi pr view <n> --full` and `gh-axi api /repos/{owner}/{repo}/pulls/<n>`. Edit it only when `head.repo.full_name` matches `base.repo.full_name` (this checkout's remote repository, never a fork), `head.ref` matches the branch whose diff you drafted, and `head.sha` matches the local pushed commit (`git rev-parse HEAD`). If repo, base, head branch, or head commit disagree, stop and warn the operator. Do not publish a local diff onto a different PR.
   - Else list open PRs for this `head` (and `base` when known) with `gh-axi pr list`. For every candidate PR returned, inspect `gh-axi api /repos/{owner}/{repo}/pulls/<n>` and adopt it **only** when `head.repo.full_name == base.repo.full_name`, `head.ref` matches the pushed branch, and `head.sha` matches `git rev-parse HEAD`. If a matching open PR comes from a fork or another repository, or points to a different commit than the pushed `HEAD`, **stop and warn the operator** — never edit or adopt a foreign PR. Only `pr create` when no open PR from this repository exists for that branch.
5. Create or edit with `gh-axi` (requires `gh >= 2.99.0` for `--attach`):

```sh
gh-axi pr create --title "..." --body-file <repo>/.scratch/pr-description/body.md --base <base> --head <head> [--attach 'path#alt']...
gh-axi pr edit <n> --title "..." --body-file <repo>/.scratch/pr-description/body.md [--attach 'path#alt']...
```

On a later edit of the same PR, read the remote body first (`gh-axi pr view <n> --full`). Keep existing GitHub asset URLs. Re-attach only new local files. Do not `--body-file` a draft that still contains deleted temp paths.

6. Confirm the remote body (and attachments) with `gh-axi pr view <n> --full`. Copy that confirmed remote body, with GitHub asset URLs, into `<repo>/.scratch/pr-description/body.md`. Delete temp media only after that copy. On upload failure, keep the temp file for retry; do not commit it.
7. Never merge, close, or approve from this skill.

Partial create failures matter: `pr create` can open the PR and still fail on an attachment. Before any create retry, list again by `head` and switch to edit.

## Body shape

Write the body as a cover note for a reviewer who will not read the code: they should see how data flows, which validations were added or removed, and how systems talk to each other from the body alone. Changed behavior and its effect come before implementation detail, and no section lists files one by one. Default sections when the repo has no template (headings in the project language); with a template, the Change map goes in its description or changes field, right after the summary:

When the work came from a support ticket, put the ticket link alone on the first line of the body (`Ticket: <url>`), before any section; omit the line otherwise.

1. **Summary** — problem and resulting behavior, sized to the change.

   | Change | Summary carries |
   |---|---|
   | Small or obvious | One paragraph |
   | Feature, bug fix, or refactor | Changed behavior and effect; root cause or a non-obvious approach when relevant |
   | Contract or breaking change | The affected surface (API, schema, payload, config, CLI), a compact before/after, and migration |
   | Broad, generated, or cross-cutting | Why the breadth is needed and where review should start |

2. **Change map** — required, one screen. A before/after image with a legend (cards for steps and rules, archify for connections between systems), plus the few artifacts [`references/change-map.md`](references/change-map.md) asks for the touched surfaces; each fact appears once. PRs with no runtime change (docs, config, typo, rename) write one `N/A: <reason>` line.
3. **Evidence** — observed validation only:
   - UI: before/after screenshot of the same screen and state, or a short recording, via `--attach` on publish. Required for any visible change; the Change map reuses the same assets.
   - Behavior/API/CLI: command, exit, relevant output, or failing→passing test at a named revision.
   - Docs/chore: state that runtime verification is N/A and why.
4. **Impact and rollback** — who/what is affected; git undo **and** irreversible data or external effects. Concrete statements only.

### Evidence rules

- Report only checks that ran. Mark planned checks as planned.
- Keep diagrams/pseudocode distinct from execution proof.
- Never fabricate baselines, screenshots, or green suites.
- Stay proportional in Evidence: no screenshot for non-visual work; no log dumps when a test name and exit code suffice. This limits Evidence only; the Change map is required regardless of size.

### Failure taxonomy

| Situation | Body must say |
|---|---|
| Execution failed | Scenario/command, failure, behavior **not** confirmed |
| Capture failed | Verification ran (if it did); **artifact** missing |
| Upload failed | Verification result separate; media **not** on the PR |
| Not applicable | No runtime surface; do not invent one |

A missing screenshot does not invalidate a verification that already ran. Do not claim before/after UI proof unless the GitHub asset is present.

## Title

Follow the repo's convention from `git log`. The title names the dominant change of the whole branch diff, not the latest commit. Use a concrete subject, never `update`, `cleanup`, `misc`, or `address feedback`. On a refresh, keep the existing title only when it still describes the whole diff.

## Visuals

The Change map follows [`references/change-map.md`](references/change-map.md): an image for the comparison, Mermaid only for what it cannot show. For any other visual of ownership or change shape, read `../show-me/references/visual-selection.md` directly; this shared reference does not invoke `/show-me`.

## Media

Capture screenshots and recordings outside the repo (harness temp or `/tmp`) and keep them through draft review. Never commit them. Publish steps 5 and 6 own upload, retry, and cleanup.

## Non-goals

Merge, close, CI watch, full `pr-loop`, product verification execution, feature maps, and pushing commits.
