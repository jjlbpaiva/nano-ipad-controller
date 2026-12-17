"""Gera js/fx-models.js e js/fx-params.js a partir de fx_models.c (DrD85/nano-cortex-controller, MIT, commit 7e19f2a).

Uso: python3 tools/gen_models.py caminho/para/fx_models.c
- js/fx-models.js: nome e categoria de cada modelo.
- js/fx-params.js: os parâmetros de cada modelo, na ordem dos índices que a Nano usa (FxValue, FxParameters).
"""
import json
import re
import sys

KIND = {
    "OVERDRIVE": "drive", "BASS_OVERDRIVE": "drive", "FUZZ": "drive", "COMPRESSOR": "comp",
    "EQUALIZER": "eq", "FILTER": "filter", "WAH": "wah", "UTILITY": "util", "GATE": "gate",
    "DOUBLER": "util", "PITCH": "pitch", "MODULATION": "mod", "DELAY": "delay", "REVERB": "reverb",
}
HEAD = "// Gerado por tools/gen_models.py de fx_models.c (DrD85/nano-cortex-controller, MIT, commit 7e19f2a). Não editar."
src = open(sys.argv[1], encoding="utf-8").read()

rows = re.findall(r'\{\s*(\d+),\s*"([^"]+)",\s*NANO_ICON_(\w+),', src)
out = [HEAD, "// tipo (valor que a Nano usa nos campos 48-52 do estado) -> [nome, categoria]", "export const FX_MODELS = {"]
for t, name, icon in rows:
    out.append(f'  {t}: ["{name}", "{KIND[icon]}"],')
out.append("};")
open("js/fx-models.js", "w", encoding="utf-8").write("\n".join(out) + "\n")


def num(text):
    v = float(text.rstrip("f"))
    return int(v) if v == int(v) else v


PARAM = re.compile(r'\{ "([^"]+)", NANO_PARAM_(\w+), ([^,]+), ([^,]+), ([^,]+), ([^,]+), "([^"]*)", (-?\d+), (\d+), (NULL|"(?:[^"\\]|\\.)*") \}')
out = [HEAD,
       "// tipo -> parâmetros, na ordem dos índices da Nano. Faixa: [nome, mínimo, máximo, passo, skew, unidade, casas].",
       "// Lista de opções: [nome, [opções]]. O valor da Nano vai de 0 a 1: n = ((valor - mín) / (máx - mín)) ^ skew.",
       "export const FX_PARAMS = {"]
count = 0
for block in re.finditer(r"static const nano_param_t m(\d+)_params\[\] = \{(.*?)\n\};", src, re.S):
    params = []
    lines = [line for line in block.group(2).split("\n") if line.strip()]
    for line in lines:
        m = PARAM.search(line)
        if not m:
            raise SystemExit(f"parâmetro não entendido no modelo {block.group(1)}: {line}")
        name, kind, lo, hi, step, skew, unit, decimals, options_n, options = m.groups()
        if kind == "ENUM":
            opts = json.loads(options).split("\n")
            assert len(opts) == int(options_n), (block.group(1), name)
            params.append([name, opts])
        else:
            params.append([name, num(lo), num(hi), num(step), num(skew), unit, int(decimals)])
    out.append(f"  {block.group(1)}: {json.dumps(params, ensure_ascii=False)},")
    count += 1
out.append("};")
assert count == len(rows), (count, len(rows))
open("js/fx-params.js", "w", encoding="utf-8").write("\n".join(out) + "\n")
print(f"{len(rows)} modelos, {count} com parâmetros")
