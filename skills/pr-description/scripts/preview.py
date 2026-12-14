#!/usr/bin/env python3
"""Render a PR body (Markdown + Mermaid) to a self-contained HTML file.

Usage: preview.py <body.md> [out.html]

Mermaid and marked (pinned, checksum-verified) are downloaded once to
~/.cache/pr-description/ and inlined, so the page works offline after the first
run and in previewers that do not wait for CDN scripts. A diagram that
fails to parse shows "MERMAID ERROR" in red above its source.
"""
import hashlib
import json
import pathlib
import sys
import urllib.request

# Pinned with checksums: the scripts are inlined into a page the operator opens.
LIBS = {
    "mermaid-11.17.2.min.js": (
        "https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js",
        "581ed7d74bd9048d0e3a91363927d72ef22942d7722546b27f7cc29e35390eb8",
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
<script>{lib("marked-12.0.2.min.js")}</script><script>{lib("mermaid-11.17.2.min.js")}</script>
<script>
document.getElementById('c').innerHTML = marked.parse({json.dumps(md).replace("<", "\\u003c")});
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
