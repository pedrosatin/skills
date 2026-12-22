#!/usr/bin/env python3
import json
import re
import subprocess
import sys
import tempfile
import textwrap
from html import escape
from pathlib import Path

TIPOS = {
    "novo": ("NOVO", "#dafbe1", "#1a7f37", "não existia antes"),
    "mudou": ("MUDOU", "#fff1c2", "#9a6700", "já existia, funciona diferente"),
    "saiu": ("SAIU", "#ffe2e0", "#cf222e", "não existe mais"),
    "igual": ("IGUAL", "#f6f8fa", "#818b98", "sem mudança"),
}
FONTE = "Liberation Sans, DejaVu Sans, sans-serif"
LARGURA, MARGEM, VAO, COLUNAS = 1000, 12, 12, 4
CARTAO = (LARGURA - 2 * MARGEM - (COLUNAS - 1) * VAO) / COLUNAS
LINHA = 18
ARCHIFY = Path(__file__).resolve().parents[2] / "archify/bin/archify.mjs"


def texto(x, y, valor, cor="#1f2328", peso=400, tamanho=14):
    return f'<text x="{x:.0f}" y="{y:.0f}" fill="{cor}" font-weight="{peso}" font-size="{tamanho}">{escape(valor)}</text>'


def caixa(x, y, w, h, fundo, borda="none", raio=6):
    return f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" rx="{raio}" fill="{fundo}" stroke="{borda}" stroke-width="1.5"/>'


def selo(x, y, tipo):
    rotulo, fundo, cor, _ = TIPOS[tipo]
    return caixa(x, y, 58, 20, fundo, cor, 4) + (
        f'<text x="{x + 29:.0f}" y="{y + 14:.0f}" fill="{cor}" font-weight="700" font-size="11" text-anchor="middle">{rotulo}</text>'
    )


def legenda(tipos, y):
    partes, x = [], MARGEM
    for tipo in [t for t in TIPOS if t in tipos]:
        partes.append(selo(x, y, tipo))
        partes.append(texto(x + 66, y + 15, TIPOS[tipo][3], "#59636e", tamanho=13))
        x += 66 + len(TIPOS[tipo][3]) * 6.6 + 24
    return "".join(partes)


def blocos(item):
    if item["tipo"] == "igual":
        return []
    lados = [("ANTES", item.get("antes") or "não existia"), ("DEPOIS", item.get("depois") or "não existe mais")]
    return [(nome, textwrap.wrap(valor, 27)) for nome, valor in lados]


def altura_cartao(item):
    return 44 + sum(len(linhas) * LINHA + 30 for _, linhas in blocos(item))


def cartao(x, y, h, numero, item):
    _, fundo, cor, _ = TIPOS[item["tipo"]]
    igual = item["tipo"] == "igual"
    partes = [
        caixa(x, y, CARTAO, h, "#f6f8fa" if igual else "#ffffff", "#d1d9e0" if igual else cor, 8),
        texto(x + 10, y + 25, f'{numero}. {item["etapa"]}', "#818b98" if igual else "#1f2328", 700),
        selo(x + CARTAO - 66, y + 10, item["tipo"]),
    ]
    topo = y + 40
    for nome, linhas in blocos(item):
        depois = nome == "DEPOIS"
        altura = len(linhas) * LINHA + 24
        partes.append(caixa(x + 8, topo, CARTAO - 16, altura, fundo if depois else "#f0f2f5"))
        partes.append(texto(x + 16, topo + 15, nome, cor if depois else "#59636e", 700, 10))
        for i, linha in enumerate(linhas):
            partes.append(texto(x + 16, topo + 32 + i * LINHA, linha, "#1f2328" if depois else "#59636e", 700 if depois else 400))
        topo += altura + 6
    return "".join(partes)


def cartoes(dados, saida):
    etapas = dados["etapas"]
    partes = [texto(MARGEM, 28, dados["titulo"], peso=700, tamanho=16), legenda({e["tipo"] for e in etapas}, 42)]
    y = 78
    for inicio in range(0, len(etapas), COLUNAS):
        fila = etapas[inicio : inicio + COLUNAS]
        h = max(altura_cartao(item) for item in fila)
        for i, item in enumerate(fila):
            partes.append(cartao(MARGEM + i * (CARTAO + VAO), y, h, inicio + i + 1, item))
        y += h + VAO
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{LARGURA}" height="{y}" font-family="{FONTE}">'
        f'<rect width="100%" height="100%" fill="#ffffff"/>{"".join(partes)}</svg>'
    )
    subprocess.run(["rsvg-convert", "-z", "2", "-o", saida], input=svg.encode(), check=True)


ESTADOS = {"added": "novo", "changed": "mudou", "removed": "saiu", "same": "igual"}


def com_antes_e_depois(antes, depois):
    anteriores = {c["id"]: c.get("sublabel", "") for c in antes["components"]}
    for c in depois["components"]:
        anterior, atual = anteriores.get(c["id"]), c.get("sublabel", "")
        if anterior is not None and anterior != atual:
            c.update(sublabel=f"ANTES: {anterior or 'nada'}", tag=f"DEPOIS: {atual or 'nada'}")


def estilo():
    regras = [
        f"#palco text{{font-family:{FONTE}!important}}",
        "#palco .delta-node-marker,#palco .delta-edge-marker,#palco .semantic-sigil,#palco .c-grid{display:none}",
        "#palco text[data-tag]{font-size:11px!important;font-weight:700;fill:#1f2328!important}",
        "#palco path[data-edge-id]{stroke-width:2!important;stroke-dasharray:none!important}",
    ]
    for estado, tipo in ESTADOS.items():
        _, fundo, cor, _ = TIPOS[tipo]
        no = f'#palco g[data-node-id][data-delta-state="{estado}"]>rect:last-of-type'
        regras.append(f"{no}{{fill:{fundo}!important;stroke:{cor}!important;stroke-width:1.5!important;stroke-dasharray:none!important}}")
        regras.append(f'#palco path[data-edge-id][data-delta-state="{estado}"]{{stroke:{cor}!important}}')
    regras.append('#palco path[data-edge-id][data-delta-state="removed"]{stroke-dasharray:7 5!important}')
    return "".join(regras)


def montar_palco(titulo, tipos):
    cabecalho = (
        f'<svg viewBox="0 0 {LARGURA} 72" width="{LARGURA}" style="display:block">'
        f"{texto(MARGEM, 28, titulo, peso=700, tamanho=16)}{legenda(tipos, 42)}</svg>"
    )
    selos = {estado: selo(0, 0, tipo) for estado, tipo in ESTADOS.items() if tipo != "igual"}
    return f"""<style>{estilo()}</style><script>addEventListener('load', () => {{
      document.documentElement.dataset.theme !== 'light' && document.getElementById('theme').click();
      const desenho = document.querySelector("svg[aria-labelledby^='delta-head']");
      const palco = document.createElement('div');
      palco.id = 'palco';
      palco.innerHTML = {json.dumps(cabecalho)};
      palco.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99999';
      document.body.append(palco);
      palco.append(desenho);
      const selos = {json.dumps(selos)};
      const caixas = [...desenho.querySelectorAll('g[data-node-id]')].map((no) => {{
        no.querySelectorAll('text').forEach((t) => t.textContent.trim().startsWith('DEPOIS:') && t.setAttribute('data-tag', ''));
        const b = no.querySelector(':scope > rect:last-of-type').getBBox();
        const s = selos[no.dataset.deltaState];
        if (s) {{
          const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          g.setAttribute('transform', `translate(${{b.x + b.width - 66}} ${{b.y - 10}})`);
          g.innerHTML = s;
          desenho.append(g);
        }}
        return b;
      }});
      const x = Math.min(...caixas.map((b) => b.x)) - 12, y = Math.min(...caixas.map((b) => b.y)) - 24;
      const w = Math.max(...caixas.map((b) => b.x + b.width)) + 12 - x, h = Math.max(...caixas.map((b) => b.y + b.height)) + 24 - y;
      desenho.setAttribute('viewBox', `${{x}} ${{y}} ${{w}} ${{h}}`);
      desenho.style.cssText = 'display:block;width:{LARGURA}px;height:auto;opacity:1;animation:none';
      document.title = 72 + Math.ceil(h * {LARGURA} / w);
    }})</script>"""


def chrome(pagina, *opcoes):
    return subprocess.run(
        ["google-chrome-stable", "--headless", "--hide-scrollbars", "--force-device-scale-factor=2",
         "--virtual-time-budget=4000", *opcoes, f"file://{pagina}"],
        check=True, capture_output=True, text=True,
    ).stdout


def ligacoes(dados, saida):
    com_antes_e_depois(dados["antes"], dados["depois"])
    with tempfile.TemporaryDirectory(dir=Path.cwd()) as pasta:
        pasta = Path(pasta)
        for lado in ("antes", "depois"):
            doc = dados[lado]
            doc.update(schema_version=1, diagram_type="architecture")
            doc["meta"] = {"title": dados["titulo"], "output": f"{lado}.html", "legend": {"mode": "hidden"}}
            (pasta / f"{lado}.json").write_text(json.dumps(doc, ensure_ascii=False))
        r = subprocess.run(
            ["node", str(ARCHIFY), "compare", "architecture", "antes.json", "depois.json", "delta.html", "--json"],
            cwd=pasta, capture_output=True, text=True,
        )
        if r.returncode:
            sys.exit(r.stdout + r.stderr)
        html = (pasta / "delta.html").read_text()
        desenho = html[html.index("delta-head"):]
        desenho = desenho[: desenho.index("</svg>")]
        tipos = {tipo for estado, tipo in ESTADOS.items() if f'data-delta-state="{estado}"' in desenho}
        pagina = pasta / "delta.html"
        pagina.write_text(html.replace("</body>", montar_palco(dados["titulo"], tipos) + "</body>"))
        altura = re.search(r"<title>(\d+)</title>", chrome(pagina, "--dump-dom")).group(1)
        chrome(pagina, f"--window-size={LARGURA},{altura}", f"--screenshot={Path(saida).resolve()}")


def main():
    if len(sys.argv) != 3:
        sys.exit("uso: comparacao.py <dados.json> <saida.png>")
    dados = json.loads(Path(sys.argv[1]).read_text())
    (cartoes if "etapas" in dados else ligacoes)(dados, sys.argv[2])


if __name__ == "__main__":
    main()
