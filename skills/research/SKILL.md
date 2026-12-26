---
name: research
description: Investigate a topic against primary sources and save findings to Markdown. Use when researching a topic, gathering doc/API facts, or delegating reading to a background agent.
---

Spin up a **background agent** to do the research, so you keep working while it reads. Start it with a fresh context window.

Its job:

1. Investigate the question against **primary sources** (official docs, source code, specs, first-party APIs), not a secondary write-up of them.
2. Write the findings to a **single Markdown file**. Every claim cites the source that owns it.
3. Save the file where the repo already keeps research notes. If there is no convention, resolve the **primary worktree** and write `<primary>/.scratch/research/<slug>.md` (not only inside a disposable agent worktree). Tell the operator the path.

Done when every claim has a primary source, the file is written, and the path is reported.
