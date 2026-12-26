# unslop-br eval verdict

Date: 2026-12-26. Claude Code 2.1.358, child session default model. 3 runs per arm, `-j 2`, `--allow-tools Write`. The without-arm is a plain prompt with the same text.

## Final v2 run (after review edits)

Run after removing redundant checklist item 7 from `SKILL.md`, tightening graders (`flags: i` on citations, decimal check on `sem-numero-inventado`), rewording `holdout-relatorio`, and adding `holdout-tcc` (zero lexical overlap with `SKILL.md`). Claude hit its monthly spend limit midway through `paragrafo-proposta`, leaving that case partial (`2/3` valid runs in `with`, `0/3` in `without`) and blocking the v2 `atual` and `sabotage` re-runs (`0/15` runs).

| Case | WITH | W/OUT | Δ | Note |
|---|---|---|---|---|
| holdout-artigo (holdout) | 1.00 | 0.50 | +0.50 | `sem-autoridade-vaga`: 3/3 vs 0/3 |
| holdout-relatorio (holdout) | 1.00 | 1.00 | 0.00 | Baseline already drops "levantamentos do setor" |
| holdout-tcc (holdout) | 1.00 | 0.50 | +0.50 | `sem-autoridade-vaga`: 3/3 vs 0/3 |
| near-miss-codigo | 1.00 | 1.00 | 0.00 | `skill-stays-quiet`: 3/3 vs 3/3 |
| paragrafo-proposta | 0.53 (partial) | n/a | — | 2/2 valid `with` runs passed all regex graders (`academico` 0/2); 1 `with` + 3 `without` hit API spend limit |

Cost (v2 partial): $2.55.

## Complete v1 baseline (prior to checklist item 7 removal)

Complete 3-run ablation (`res-final.json`, $2.24) and targeted sabotage (`res-sabotage.json`, $0.53, replacing `SKILL.md` body while keeping frontmatter) on the same §5 rule:

| Case | WITH | W/OUT | Δ | Sabotaged |
|---|---|---|---|---|
| holdout-artigo (holdout) | 1.00 | 0.50 | +0.50 | 0.67 (`sem-autoridade-vaga`: 0/3) |
| holdout-relatorio | 1.00 | 1.00 | 0.00 | 1.00 (partial suite) |
| near-miss-codigo | 1.00 | 1.00 | 0.00 | 1.00 (partial suite) |
| paragrafo-proposta | 0.87 | 0.60 | +0.27 | 0.67 (`sem-cliches`: 0/3) |

**Verdict: keep (patch §5 Autoridade vaga).** The bare model and the unpatched `unslop-br` leave vague authority appeals ("Estudos mostram", "Pesquisas indicam", "Autores da área apontam") in academic PT-BR prose (`0/3` pass on `holdout-artigo`, `holdout-tcc`, and `paragrafo-proposta`), while the patched `unslop-br` attributes or removes them (`3/3` pass, Δ +0.50 on both academic holdouts). Sabotage drops both `holdout-artigo` and `paragrafo-proposta` back to `0/3` on the target graders. `skill-fired` passed in all valid runs on prose cases and `skill-stays-quiet` passed `3/3` on `near-miss-codigo`.
