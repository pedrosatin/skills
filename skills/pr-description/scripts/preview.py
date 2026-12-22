#!/usr/bin/env python3
"""Render a PR body (Markdown + Mermaid) to a self-contained HTML file.

Usage: preview.py <body.md> [out.html]

Mermaid and marked (pinned, checksum-verified) are downloaded once to
~/.cache/pr-description/ and inlined. Every Mermaid block is rendered twice
(light and dark) because GitHub renders Mermaid in an iframe following the
user's color_mode; a diagram that only works in one theme lies to the reviewer.
Hardcoded light-only backgrounds are rejected with a contrast warning: use
Notes/text markers or pair fills with an explicit dark color instead.
"""
import hashlib
import html
import json
import pathlib
import re
import sys
import urllib.request

# Pinned with checksums: the scripts are inlined into a page the operator opens.
LIBS = {
    "mermaid-12.3.0.min.js": (
        "https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.min.js",
        "336df803d87a38b70a01e736e666c8f7601d2ce42f5e47c8fafe5d721074b9a3",
    ),
    "marked-12.0.2.min.js": (
        "https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js",
        "15fabce5b65898b32b03f5ed25e9f891a729ad4c0d6d877110a7744aa847a894",
    ),
}
CACHE = pathlib.Path.home() / ".cache" / "pr-description"


def lib(name: str) -> str:
    url, sha256 = LIBS[name]
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        try:
            data = urllib.request.urlopen(url, timeout=30).read()
        except OSError as error:
            sys.exit(f"preview.py: {name} is not cached and the download failed ({error}). "
                     f"Connect once, or place the file at {path}.")
        if hashlib.sha256(data).hexdigest() != sha256:
            sys.exit(f"preview.py: checksum mismatch for {url}; nothing was written.")
        path.write_bytes(data)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha256:
        sys.exit(f"preview.py: cached {path} does not match its checksum; delete it and rerun.")
    return data.decode()


def contrast_warnings(md: str) -> list[str]:
    warnings: list[str] = []
    blocks = re.findall(r"```mermaid\n(.*?)```", md, re.S)
    for block_idx, block in enumerate(blocks, 1):
        kind = block.strip().split("\n", 1)[0].strip() or "mermaid"
        for line_no, line in enumerate(block.splitlines(), 1):
            where = f"bloco {block_idx} ({kind}) linha {line_no}"
            if re.match(r"^\s*rect\b", line):
                warnings.append(
                    f"{where}: `rect` pinta um fundo fixo no sequenceDiagram e não "
                    "ajusta a cor do texto no tema escuro do GitHub. Remova o rect e "
                    "destaque com Note over/alt/opt ou texto no rótulo."
                )
            for pattern, label in (
                (r"\bclassDef\b(.*)", "classDef"),
                (r"\bstyle\s+\S+\b(.*)", "style"),
            ):
                match = re.search(pattern, line)
                if not match:
                    continue
                rest = match.group(1)
                if re.search(r"\bfill\s*:", rest, re.I) and not re.search(
                    r"\bcolor\s*:", rest, re.I
                ):
                    warnings.append(
                        f"{where}: `{label}` tem fill sem color explícito; no tema "
                        "escuro do GitHub o texto pode ficar claro sobre o fill claro. "
                        "Use color:#000 (ou escuro) ou marque o delta com texto."
                    )
    return warnings


def main() -> None:
    src = pathlib.Path(sys.argv[1])
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else src.with_suffix(".html")
    md = src.read_text()
    warnings = contrast_warnings(md)
    for warning in warnings:
        print(f"AVISO DE CONTRASTE: {warning}", file=sys.stderr)

    warning_html = "".join(
        f"<pre class=err>AVISO DE CONTRASTE: {html.escape(warning)}</pre>"
        for warning in warnings
    )
    html_out = (
        """<!doctype html><html><head><meta charset=utf-8><title>{title}</title>
<style>
body{font-family:var(--font-sans,system-ui);margin:24px;color-scheme:light dark}
table{border-collapse:collapse;width:100%;font-size:13px}
td,th{border:1px solid var(--border,#ccc);padding:6px 8px;text-align:left;vertical-align:top}
code{font-family:var(--font-mono,monospace);font-size:12px}
.pair{display:flex;flex-direction:column;gap:8px;margin:12px 0 24px}
.panel{padding:10px;border-radius:8px;border:1px solid #d0d7de}
.panel.light{background:#fff;color:#1f2328}
.panel.dark{background:#0d1117;color:#e6edf3;border-color:#30363d}
.tag{font:12px var(--font-mono,monospace);opacity:.8;margin-bottom:6px}
.mm{overflow-x:auto;padding:12px;border-radius:8px}
.mm svg{max-width:100%;height:auto}
.err{color:#cf222e;font-weight:bold;white-space:pre-wrap}
</style></head><body><div id=warnings>__WARNINGS__</div><div id=c></div>
<script>__MARKED__</script><script>__MERMAID__</script>
<script>
document.getElementById('c').innerHTML = marked.parse(__MARKDOWN__);
let i = 0;
(async () => {
  for (const el of [...document.querySelectorAll('code.language-mermaid')]) {
    const pre = el.parentElement;
    const code = el.textContent;
    const block = i++;
    const errors = [];
    let lightSvg = '';
    let darkSvg = '';
    try {
      mermaid.initialize({startOnLoad: false, theme: 'default'});
      lightSvg = (await mermaid.render('ml' + block, code)).svg;
    } catch (e) {
      errors.push('tema claro: ' + (e.message || e));
    }
    try {
      mermaid.initialize({startOnLoad: false, theme: 'dark'});
      darkSvg = (await mermaid.render('md' + block, code)).svg;
    } catch (e) {
      errors.push('tema escuro: ' + (e.message || e));
    }
    const wrap = document.createElement('div');
    wrap.className = 'pair';
    if (errors.length) {
      const err = document.createElement('pre');
      err.className = 'err';
      err.textContent = 'MERMAID ERROR (bloco ' + (block + 1) + '): ' + errors.join(' | ');
      wrap.appendChild(err);
    }
    for (const [label, cls, svg] of [
      ['tema claro', 'light', lightSvg],
      ['tema escuro (GitHub)', 'dark', darkSvg],
    ]) {
      if (!svg) continue;
      const panel = document.createElement('div');
      panel.className = 'panel ' + cls;
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.textContent = 'bloco ' + (block + 1) + ' · ' + label;
      const mm = document.createElement('div');
      mm.className = 'mm';
      mm.innerHTML = svg;
      panel.appendChild(tag);
      panel.appendChild(mm);
      wrap.appendChild(panel);
    }
    pre.replaceWith(wrap);
  }
})();
</script></body></html>"""
        .replace("{title}", html.escape(src.name))
        .replace("__WARNINGS__", warning_html)
        .replace("__MARKED__", lib("marked-12.0.2.min.js"))
        .replace("__MERMAID__", lib("mermaid-12.3.0.min.js"))
        .replace(
            "__MARKDOWN__",
            json.dumps(md).replace("<", "\\u003c"),
        )
    )
    out.write_text(html_out)
    print(out)
    if warnings:
        sys.exit(2)


if __name__ == "__main__":
    main()
