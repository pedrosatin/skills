#!/usr/bin/env python3
"""Render a PR body (Markdown + Mermaid) to a self-contained HTML file.

Usage: preview.py <body.md> [out.html]

Mermaid and marked are cached under ~/.cache/pr-description/ so the page works
offline and in previewers that do not wait for CDN scripts. A diagram that
fails to parse shows "MERMAID ERROR" in red above its source.
"""
import json
import pathlib
import sys
import urllib.request

LIBS = {
    "mermaid.min.js": "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js",
    "marked.min.js": "https://cdn.jsdelivr.net/npm/marked@12/marked.min.js",
}
CACHE = pathlib.Path.home() / ".cache" / "pr-description"


def lib(name: str) -> str:
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(LIBS[name], path)
    return path.read_text()


def main() -> None:
    src = pathlib.Path(sys.argv[1])
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else src.with_suffix(".html")
    md = src.read_text()
    html = f"""<!doctype html><html><head><meta charset=utf-8><title>{src.name}</title>
<style>
body{{font-family:var(--font-sans,system-ui);}}
table{{border-collapse:collapse;width:100%;font-size:13px}}
td,th{{border:1px solid var(--border,#ccc);padding:6px 8px;text-align:left;vertical-align:top}}
code{{font-family:var(--font-mono,monospace);font-size:12px}}
.mm{{overflow-x:auto;background:#fff;border-radius:var(--radius,8px);padding:16px;margin:8px 0}}
.err{{color:#cf222e;font-weight:bold}}
</style></head><body><div id=c></div>
<script>{lib("marked.min.js")}</script><script>{lib("mermaid.min.js")}</script>
<script>
document.getElementById('c').innerHTML = marked.parse({json.dumps(md)});
mermaid.initialize({{startOnLoad:false, theme:'default'}});
(async () => {{
  let i = 0;
  for (const el of [...document.querySelectorAll('code.language-mermaid')]) {{
    const pre = el.parentElement;
    try {{
      const r = await mermaid.render('m' + (i++), el.textContent);
      const d = document.createElement('div'); d.className = 'mm'; d.innerHTML = r.svg; pre.replaceWith(d);
    }} catch (e) {{
      pre.insertAdjacentHTML('beforebegin', '<pre class=err>MERMAID ERROR: ' + e.message + '</pre>');
    }}
  }}
}})();
</script></body></html>"""
    out.write_text(html)
    print(out)


if __name__ == "__main__":
    main()
