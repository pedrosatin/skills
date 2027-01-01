# skills

Thirty-two skills that teach coding agents how I like work done: planning, pull requests, code quality and frontend. They work with Claude Code, Codex, Gemini, Cursor, OpenCode and other agents.

```sh
npx skills add pedrosatin/skills
```

Skills worth trying first:

- **[`pr-loop`](skills/pr-loop/SKILL.md).** Takes one backlog item from code to a reviewed pull request.
- **[`grilling`](skills/grilling/SKILL.md).** Questions your plan before anyone writes code. `to-spec` and `to-tickets` turn the answers into work.
- **[`clean-crap`](skills/clean-crap/SKILL.md).** Blocks delivery when complex JavaScript or TypeScript lacks tests.
- **[`frontend`](skills/frontend/SKILL.md).** Builds, reviews, and finds what to improve in a web UI, opening a specialist guide only when the task needs one.
- **[`archify`](skills/archify/SKILL.md).** Draws architecture diagrams as interactive HTML.

> [!IMPORTANT]
> Skills are instructions your agent will follow, and some of them run scripts, open pull requests or merge them. Read a skill before installing it.

<details>
<summary>All skills, by origin</summary>

Original skills:

- `skill-eval`: measures one skill with and without it through `claude plugin eval` and records keep, patch, or kill (Claude Code only).
- `prune-agent-config`: periodic pass that prunes instruction files and skills across harnesses, proving each cut.
- `review-lesson`: turns one review miss or false positive into the cheapest durable guard.
- `goal-brief`: turns a vague task into one prompt with a goal and a check that is red today.
- `publication-hygiene`: keeps operational WIP out of commits and PRs and applies the provenance rules before publication.
- `pr-description`: drafts a local PR body from observed validation, or creates/edits the remote PR with evidence attachments (adapted from Matt Pocock's `pr`; see `ATTRIBUTION.md`).
- `babysit-prs`: reviews and merges open PRs.
- `pr-loop`: delivers backlog items with implementation, product verification, review, and corrections by subagents.
- `pull-backlog`: surveys the backlog and delivers the ready tickets through `pr-loop`, two at a time, merging each PR the reviewer approves.
- `clean-crap`: gates delivery on a CRAP threshold (cyclomatic complexity joined with LCOV coverage) via a bundled JS/TS CLI.
- `validate-agent-config`: validates instruction entry points and skill configuration consistency.
- `frontend`: builds, reviews, and suggests work on web UI, and routes to the Emil Kowalski guides below.
- `setup`: initializes local specs, tickets, and the HTML Project Hub.
- `board`: opens `.scratch/index.html` and points to `/setup` when the board is missing.

Vendored skills and tools (see `ATTRIBUTION.md`):

- `graphify`: knowledge graphs and codebase navigation, from Graphify-Labs, Apache-2.0.
- `archify`: interactive HTML/SVG architecture diagrams, from tt-a1i.
- `grilling`, `to-spec`, `to-tickets`, `research`, `teach`: Matt Pocock's planning and learning workflow (local adaptations: harness question UI; grilling close + to-spec catch-up for `GLOSSARY.md` / ADRs; see `ATTRIBUTION.md`).
- `writing-for-agents`: rubric for documents an agent consumes (skills, `AGENTS.md`, `CLAUDE.md`), from Matt Pocock.
- `show-me`: concise visual sketches for conversation and PR summaries, from HumanLayer (local path and opener adaptations; see `ATTRIBUTION.md`).
- `mobile-native`, `break-ui`: make mobile web apps feel native and stress-test UI with worst-case data, from Emil Kowalski (shorter descriptions; see `ATTRIBUTION.md`).
- `emil-design-eng`, `improve-animations`, `choreograph`, `gestures`, `pick-ui-library`, `learn-taste`, `find-me-a-prompt`: Emil Kowalski's guides for motion, gestures, library choice, design rules, and prompts worth running. Manual invocation only; `frontend` reads them by path.

</details>

<details>
<summary>Requirements by skill</summary>

- Bash for `link.sh` and `validate-agent-config`.
- Node.js 20 or later for the bundled scripts (`setup`, `board`, `clean-crap`,
  `archify`). `clean-crap` also needs `npm ci --prefix skills/clean-crap` once.
- [`gh-axi`](https://github.com/kunchenguid/gh-axi) for the GitHub skills
  (`babysit-prs`, `pr-description`, `pr-loop`, `pull-backlog`); `pr-description` attachments
  need `gh` 2.99.0 or later.
- Claude Code for `skill-eval`, which runs `claude plugin eval`.
- Optional: Graphify (`uv tool install graphifyy==0.9.104`) for `graphify` and the
  graph links in the Project Hub.

</details>

<details>
<summary>Install from a clone with <code>link.sh</code></summary>

```sh
git clone https://github.com/pedrosatin/skills.git
./skills/link.sh
```

`link.sh` creates `~/.agents/skills/<name>` pointing to each folder under
`skills/`. In interactive sessions, it detects other installed harnesses
(Claude Code, Codex, Gemini) and prompts you to link them as well.
Use `./link.sh --all` to link all detected harnesses without prompting, or
`./link.sh -y` for non-interactive default mode.
A harness counts as installed when its config directory exists (`~/.claude`,
`~/.codex`, `~/.gemini`); the skill root is created when missing.
It skips existing directories and links pointing outside the repo, with a
warning. Run it from the primary checkout: it refuses to run from a linked git
worktree, because installed skills would break when the worktree is removed.
Links an earlier run made into another worktree of this repo, or into a checkout
that no longer exists, are replaced.
The script is idempotent and removes broken links pointing to the repo
or `~/.agents/skills`. Run it again after each `git pull`.

OpenCode reads `~/.agents/skills` directly. Claude Code, Codex, and Gemini read
from their respective skill roots via the created symlinks.

</details>

<details>
<summary>Folder format and language of each skill</summary>

Each folder in `skills/` is self-contained (`SKILL.md` and supporting files).

Skill text is in English (`AGENTS.md` has the full convention). The Project Hub
interface is in Portuguese.

</details>

## Contributing

To contribute a skill or report a bug, [open an issue](https://github.com/pedrosatin/skills/issues)
with a description of the proposed change or the observed behavior.

Made by [@pedrosatin](https://github.com/pedrosatin). Original skills are MIT, see [LICENSE](LICENSE). Vendored skills keep their own licenses, listed in [ATTRIBUTION.md](ATTRIBUTION.md).
