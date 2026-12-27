# graphify reference: query, path, explain

Load this when the user asks a question against an existing graph, or runs `/graphify path` or `/graphify explain`. The core's query stub points here for the full traversal flow. These flows use the `graphify query` CLI when it is available and fall back to an inline NetworkX traversal otherwise.

Two traversal modes - choose based on the question:

| Mode | Flag | Best for |
|------|------|----------|
| BFS (default) | _(none)_ | "What is X connected to?" - broad context, nearest neighbors first |
| DFS | `--dfs` | "How does X reach Y?" - trace a specific chain or dependency path |

Run the mandatory output safety check in SKILL.md first. Pass CLI inputs through the process environment or separate argv entries. Never paste values into shell source.

Check the graph exists:
```bash
"$GRAPHIFY_PYTHON" -P -c "
from pathlib import Path
if not Path('graphify-out/graph.json').exists():
    print('ERROR: No graph found. Run /graphify <path> first to build the graph.')
    raise SystemExit(1)
"
```
If it fails, stop and tell the user to run `/graphify <path>` first.

### Step 0 — Constrained query expansion (REQUIRED before traversal)

graphify's `query` CLI matches nodes via case-folded substring + IDF — there is **no stemming, no synonyms, no cross-language match** inside the binary, and the inline fallback below matches the same way. If the user's question uses different language or different domain vocabulary than the graph's labels (user says "обработчик" / graph says "handler"; user says "authentication" / graph says "Guardian"), the literal matcher returns 0 hits and the answer collapses to noise.

Fix this **without inventing tokens** by expanding the query against the actual graph vocabulary first:

1. Extract the token vocabulary from node labels:
```bash
"$GRAPHIFY_PYTHON" -P -c "
import json, re
from pathlib import Path
data = json.loads(Path('graphify-out/graph.json').read_text(encoding='utf-8'))
vocab = set()
for n in data['nodes']:
    for c in re.findall(r'[^\W\d_]+', n.get('label','') or '', re.UNICODE):
        parts = re.findall(r'[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+', c) or [c]
        for p in parts:
            t = p.lower()
            if 3 <= len(t) <= 30:
                vocab.add(t)
Path('graphify-out/.vocab.txt').write_text('\n'.join(sorted(vocab)), encoding='utf-8')
print(f'vocab: {len(vocab)} tokens')
"
```

2. Read `graphify-out/.vocab.txt`. Then for the user's question, select **up to 12 tokens from this exact list** that semantically match the query intent. Hard constraints:
   - You MUST pick only tokens present in the vocabulary file. Do NOT invent tokens.
   - If a query concept has no plausible token in the vocab, skip it — do not substitute a near-synonym from training memory.
   - If **no** vocab tokens match the query at all, output an empty list and tell the user the corpus has no relevant vocabulary for this question. Do not fabricate a search.
   - Translate cross-language: Russian "аутентификация" → look for `auth`, `credential`, `token`, `security` IFF present in vocab.
   - Morphology: "handlers" maps to `handler` IFF present; "todos" maps to `todo` IFF present.

3. Print the selection explicitly to the user before running the query, so the expansion is auditable:
```
Query expanded to (from graph vocab, N tokens): [token1, token2, ...]
```
If the list is empty, say so plainly and stop — do not proceed to traversal.

### Step 1 — Traversal

Build the **expanded query string** by joining the selected tokens with spaces. Use this string as `QUESTION` below — NOT the original user question. (The original question is preserved only for `save-result` at the end.)

Prefer the CLI when it is installed:
```bash
PYTHONSAFEPATH=1 graphify query "$QUESTION"
# or: PYTHONSAFEPATH=1 graphify query "$QUESTION" --dfs --budget 3000
```

If the CLI is unavailable, load `graphify-out/graph.json` and run the traversal inline:

1. Find the 1-3 nodes whose label best matches the expanded tokens.
2. Run the appropriate traversal from each starting node.
3. Read the subgraph - node labels, edge relations, confidence tags, source locations.
4. Answer using **only** what the graph contains. Quote `source_location` when citing a specific fact.
5. If the graph lacks enough information, say so - do not hallucinate edges.

```bash
"$GRAPHIFY_PYTHON" -P -c '
import sys, json
from networkx.readwrite import json_graph
from pathlib import Path

data = json.loads(Path("graphify-out/graph.json").read_text(encoding="utf-8"))
G = json_graph.node_link_graph(data, edges="links")

payload = json.load(sys.stdin)
question = payload["question"]
mode = payload.get("mode", "bfs")  # "bfs" or "dfs"
token_budget = int(payload.get("budget", 2000))
terms = [t.lower() for t in question.split() if len(t) >= 3]  # match the vocab threshold; keeps api/jwt/ios (#1392)

# Find best-matching start nodes
scored = []
for nid, ndata in G.nodes(data=True):
    label = ndata.get("label", "").lower()
    score = sum(1 for t in terms if t in label)
    if score > 0:
        scored.append((score, nid))
scored.sort(reverse=True)
start_nodes = [nid for _, nid in scored[:3]]

if not start_nodes:
    print("No matching nodes found for query terms:", terms)
    sys.exit(0)

subgraph_nodes = set()

if mode == "dfs":
    # DFS: follow one path as deep as possible before backtracking.
    # Depth-limited to 6 to avoid traversing the whole graph.
    visited = set()
    stack = [(n, 0) for n in reversed(start_nodes)]
    while stack:
        node, depth = stack.pop()
        if node in visited or depth > 6:
            continue
        visited.add(node)
        subgraph_nodes.add(node)
        for neighbor in G.neighbors(node):
            if neighbor not in visited:
                stack.append((neighbor, depth + 1))
else:
    # BFS: explore all neighbors layer by layer up to depth 3.
    frontier = set(start_nodes)
    subgraph_nodes = set(start_nodes)
    for _ in range(3):
        next_frontier = set()
        for n in frontier:
            for neighbor in G.neighbors(n):
                if neighbor not in subgraph_nodes:
                    next_frontier.add(neighbor)
        subgraph_nodes.update(next_frontier)
        frontier = next_frontier

# Traversal chooses the nodes; collect relationships separately so seed edges,
# cycles, and cross-links are not lost just because both endpoints were visited.
# Taking the induced subgraph also keeps edges to nodes beyond the depth limit
# out of the result. data=True retains each edge'\''s own attributes, including
# distinct parallel relationships in a MultiGraph.
subgraph_edges = [
    (u, v, edge_data)
    for u, v, edge_data in G.subgraph(subgraph_nodes).edges(data=True)
    if u != v
]

# Token-budget aware output: rank by relevance, cut at budget (~4 chars/token)
char_budget = token_budget * 4

# Score each node by term overlap for ranked output
def relevance(nid):
    label = G.nodes[nid].get("label", "").lower()
    return sum(1 for t in terms if t in label)

ranked_nodes = sorted(subgraph_nodes, key=relevance, reverse=True)

start_labels = [G.nodes[n].get("label", n) for n in start_nodes]
lines = [f"Traversal: {mode.upper()} | Start: {start_labels} | {len(subgraph_nodes)} nodes"]
for nid in ranked_nodes:
    d = G.nodes[nid]
    lbl = d.get("label", nid)
    src = d.get("source_file", "")
    loc = d.get("source_location", "")
    lines.append(f"  NODE {lbl} [src={src} loc={loc}]")
for u, v, edge_data in subgraph_edges:
    if u in subgraph_nodes and v in subgraph_nodes:
        ulbl = G.nodes[u].get("label", u)
        vlbl = G.nodes[v].get("label", v)
        rel = edge_data.get("relation", "")
        conf = edge_data.get("confidence", "")
        lines.append(f"  EDGE {ulbl} --{rel} [{conf}]--> {vlbl}")

output = "\n".join(lines)
if len(output) > char_budget:
    output = output[:char_budget] + f"\n... (truncated at ~{token_budget} token budget - use --budget N for more)"
print(output)
' <<'GRAPHIFY_QUERY_EOF'
{"question": "QUESTION", "mode": "bfs", "budget": 2000}
GRAPHIFY_QUERY_EOF
```

Replace the JSON fields in the heredoc (`question` with the **expanded** query string, `mode` with `"bfs"` or `"dfs"`, and `budget` with the token budget, default `2000`). Never interpolate free text into double-quoted shell arguments. Then answer based on the subgraph output above, using only what the graph contains.

**Bypass check (hub/bridge questions only, #4426).** If the question is about why a node bridges communities or has unusually many edges (a hub/god node), the neighbour listing above only shows code that already has an edge to it — it cannot show code that does the hub's job without ever calling it. Before finalizing the answer: pick one or two literal, distinctive things the hub does (a hard-coded constant it wraps, a specific string it returns, the exact computation in its body), then grep the corpus for that literal text in files that have **no edge** to the hub node in the subgraph above. Report any hits separately, labeled "Bypasses", distinct from the normal neighbour list — each is a file that reimplements the hub instead of using it. Also check whether the hub's own community label names a different node: a shared utility is often clustered into its heaviest consumer's community, so the label can read as if that consumer were the bridge. If so, say so plainly in the answer rather than letting the label stand unquestioned.

After writing the answer, save it back into the graph so it improves future queries. Pass the question, answer, nodes, and optional `outcome`/`correction` via a single-quoted JSON heredoc on stdin (never inside double-quoted shell arguments). Include the expanded tokens inside the `answer` text (e.g. `"Expanded from original query via vocab: [tokens]. Then traversed..."`) so the next `--update` extracts the expansion history as a graph node:

```bash
"$GRAPHIFY_PYTHON" -P -c '
import json, subprocess, sys
p = json.load(sys.stdin)
cmd = [
    sys.executable, "-P", "-m", "graphify", "save-result",
    "--question", p["question"],
    "--answer", p["answer"],
    "--type", p["type"],
    "--nodes", *p.get("nodes", []),
]
if p.get("outcome"):
    cmd += ["--outcome", p["outcome"]]
if p.get("correction"):
    cmd += ["--correction", p["correction"]]
subprocess.run(cmd, check=True)
' <<'GRAPHIFY_RESULT_EOF'
{"question": "ORIGINAL_QUESTION", "answer": "ANSWER", "type": "query", "nodes": ["NODE1", "NODE2"]}
GRAPHIFY_RESULT_EOF
```

Replace the JSON fields in the heredoc with the user's verbatim question, your full answer text (containing the expanded-token trace), and the list of node labels you cited. This closes the feedback loop: the next `--update` will extract this Q&A as a node in the graph.

**Work memory (self-improving loop).** Add `"outcome": "useful|dead_end|corrected"` (and `"correction": "the right answer"` when correcting) to the JSON payload above so future sessions learn from this one:

- `useful` — the cited nodes answered the question well (they become *preferred sources*).
- `dead_end` — the question/path led nowhere; don't re-derive it next time.
- `corrected` — the saved answer was wrong; `--correction` records what was right.

At the **start** of graph work, refresh and read the lessons: run `PYTHONSAFEPATH=1 graphify reflect --if-stale` (cheap, deterministic, no LLM; `--if-stale` makes it a no-op when `LESSONS.md` is already newer than every input, e.g. when the git hook just refreshed it), then read `graphify-out/reflections/LESSONS.md`. It lists **preferred sources** (start there), **known dead ends** (skip them), and prior **corrections**. Running `reflect` yourself keeps the lessons current even without the git hook installed; if the post-commit hook *is* installed, `--if-stale` means your session-start run costs almost nothing.

---

## For /graphify path

Find the shortest path between two named concepts in the graph. Prefer the CLI when installed:

```bash
PYTHONSAFEPATH=1 graphify path "$NODE_A" "$NODE_B"
```

If the CLI is unavailable, run it inline (pass node names via the single-quoted JSON heredoc on stdin):

```bash
"$GRAPHIFY_PYTHON" -P -c '
import json, sys
import networkx as nx
from networkx.readwrite import json_graph
from pathlib import Path

data = json.loads(Path("graphify-out/graph.json").read_text(encoding="utf-8"))
G = json_graph.node_link_graph(data, edges="links")

payload = json.load(sys.stdin)
a_term = payload["node_a"]
b_term = payload["node_b"]

def find_node(term):
    term = term.lower()
    scored = sorted(
        [(sum(1 for w in term.split() if w in G.nodes[n].get("label","").lower()), n)
         for n in G.nodes()],
        reverse=True
    )
    return scored[0][1] if scored and scored[0][0] > 0 else None

src = find_node(a_term)
tgt = find_node(b_term)

if not src or not tgt:
    print(f"Could not find nodes matching: {a_term!r} or {b_term!r}")
    sys.exit(0)

try:
    path = nx.shortest_path(G, src, tgt)
    print(f"Shortest path ({len(path)-1} hops):")
    for i, nid in enumerate(path):
        label = G.nodes[nid].get("label", nid)
        if i < len(path) - 1:
            _raw = G[nid][path[i+1]]; edge = next(iter(_raw.values()), {}) if isinstance(G, nx.MultiGraph) else _raw
            rel = edge.get("relation", "")
            conf = edge.get("confidence", "")
            print(f"  {label} --{rel}--> [{conf}]")
        else:
            print(f"  {label}")
except nx.NetworkXNoPath:
    print(f"No path found between {a_term!r} and {b_term!r}")
except nx.NodeNotFound as e:
    print(f"Node not found: {e}")
' <<'GRAPHIFY_PATH_EOF'
{"node_a": "NODE_A", "node_b": "NODE_B"}
GRAPHIFY_PATH_EOF
```

Replace `node_a` and `node_b` in the heredoc with the actual concept names from the user. Then explain the path in plain language - what each hop means, why it's significant.

After writing the explanation, save it back via stdin JSON:

```bash
"$GRAPHIFY_PYTHON" -P -c '
import json, subprocess, sys
p = json.load(sys.stdin)
subprocess.run([
    sys.executable, "-P", "-m", "graphify", "save-result",
    "--question", p["question"],
    "--answer", p["answer"],
    "--type", p["type"],
    "--nodes", *p.get("nodes", []),
], check=True)
' <<'GRAPHIFY_RESULT_EOF'
{"question": "Path from NODE_A to NODE_B", "answer": "ANSWER", "type": "path_query", "nodes": ["NODE_A", "NODE_B"]}
GRAPHIFY_RESULT_EOF
```

---

## For /graphify explain

Give a plain-language explanation of a single node - everything connected to it. Prefer the CLI when installed:

```bash
PYTHONSAFEPATH=1 graphify explain "$NODE_NAME"
```

If the CLI is unavailable, run it inline (pass the node name via the single-quoted heredoc on stdin):

```bash
"$GRAPHIFY_PYTHON" -P -c '
import json, sys
import networkx as nx
from networkx.readwrite import json_graph
from pathlib import Path

data = json.loads(Path("graphify-out/graph.json").read_text(encoding="utf-8"))
G = json_graph.node_link_graph(data, edges="links")

term = sys.stdin.read().strip()
term_lower = term.lower()

# Find best matching node
scored = sorted(
    [(sum(1 for w in term_lower.split() if w in G.nodes[n].get("label","").lower()), n)
     for n in G.nodes()],
    reverse=True
)
if not scored or scored[0][0] == 0:
    print(f"No node matching {term!r}")
    sys.exit(0)

nid = scored[0][1]
data_n = G.nodes[nid]
lbl = data_n.get("label", nid)
src = data_n.get("source_file", "unknown")
ftype = data_n.get("file_type", "unknown")
print(f"NODE: {lbl}")
print(f"  source: {src}")
print(f"  type: {ftype}")
print(f"  degree: {G.degree(nid)}")
print()
print("CONNECTIONS:")
for neighbor in G.neighbors(nid):
    _raw = G[nid][neighbor]; edge = next(iter(_raw.values()), {}) if isinstance(G, nx.MultiGraph) else _raw
    nlabel = G.nodes[neighbor].get("label", neighbor)
    rel = edge.get("relation", "")
    conf = edge.get("confidence", "")
    src_file = G.nodes[neighbor].get("source_file", "")
    print(f"  --{rel}--> {nlabel} [{conf}] ({src_file})")
' <<'GRAPHIFY_NODE_EOF'
NODE_NAME
GRAPHIFY_NODE_EOF
```

Replace `NODE_NAME` in the heredoc with the concept the user asked about. Then write a 3-5 sentence explanation of what this node is, what it connects to, and why those connections are significant. Use the source locations as citations.

After writing the explanation, save it back via stdin JSON:

```bash
"$GRAPHIFY_PYTHON" -P -c '
import json, subprocess, sys
p = json.load(sys.stdin)
subprocess.run([
    sys.executable, "-P", "-m", "graphify", "save-result",
    "--question", p["question"],
    "--answer", p["answer"],
    "--type", p["type"],
    "--nodes", *p.get("nodes", []),
], check=True)
' <<'GRAPHIFY_RESULT_EOF'
{"question": "Explain NODE_NAME", "answer": "ANSWER", "type": "explain", "nodes": ["NODE_NAME"]}
GRAPHIFY_RESULT_EOF
```
