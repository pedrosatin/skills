---
name: validate-agent-config
description: "Validate the machine's agent configuration: instruction files (AGENTS.md, CLAUDE.md, GEMINI.md, a shared rules file), symlinks, @ imports, skill frontmatter, and referenced binaries. Use when asked to validate, audit, or check the health of skills, rules, or harness integration."
disable-model-invocation: true
---

# Validate agent configuration

Run the validator and report the result. The script is the home for what is
checked and in which order.

```sh
bash "$HOME/.agents/skills/validate-agent-config/scripts/validate.sh"
```

From a clone of this repository, `bash skills/validate-agent-config/scripts/validate.sh`
lints the checkout's `skills/` catalog as well as the installed skill roots.

## Machine settings

Without configuration, the script checks the skill roots, SKILL.md
conventions, and this repository, found through the skill's symlink (set
`SKILLS_REPO` when the skill was installed as a copy). Layout rules that only hold on one machine
come from an optional bash file, sourced from
`${XDG_CONFIG_HOME:-~/.config}/validate-agent-config/config.sh` (override the
path with `VALIDATE_AGENT_CONFIG`). Values in that file win over the
environment. The variables and their meaning are listed at the top of
`scripts/validate.sh`. Setting `CONTEXT` to an absolute path (for example
`"$HOME/AGENTS.md"`) turns on the
entry-point checks: each harness entry file must link to that shared rules
file, and each `CLAUDE.md` in `CLAUDE_DIRS` must be a real file whose `@`
imports resolve.

## Interpreting results

- `ERROR` requires a fix before treating the machine as healthy: broken
  symlinks, skill links that resolve into a linked git worktree, missing
  paths, missing SKILL.md files, or `name:` not matching the directory. Exit 1.
  Fix a worktree link from the skill's primary checkout: for this repository,
  `./link.sh` there replaces links into its other worktrees and links whose
  checkout is gone.
- `WARNING` is a deviation that may have a reason: a missing expected tool, a
  skill without trigger phrases, or a SKILL.md over 350 lines (the threshold
  applies even when `references/` or `scripts/` exist). Exit 0.
- After fixes, rerun until the result is `CLEAN`, or `CLEAN WITH WARNINGS`
  you can justify.
