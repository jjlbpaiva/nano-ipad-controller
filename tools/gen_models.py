"""Gera js/fx-models.js a partir de fx_models.c (DrD85/nano-cortex-controller, MIT, commit 7e19f2a).

Uso: python3 tools/gen_models.py caminho/para/fx_models.c > js/fx-models.js
Só nome, tipo e categoria de cada modelo; os parâmetros ficam para o editor (fora da v1).
"""
import re
import sys

KIND = {
    "OVERDRIVE": "drive", "BASS_OVERDRIVE": "drive", "FUZZ": "drive", "COMPRESSOR": "comp",
    "EQUALIZER": "eq", "FILTER": "filter", "WAH": "wah", "UTILITY": "util", "GATE": "gate",
    "DOUBLER": "util", "PITCH": "pitch", "MODULATION": "mod", "DELAY": "delay", "REVERB": "reverb",
}
src = open(sys.argv[1], encoding="utf-8").read()
rows = re.findall(r'\{\s*(\d+),\s*"([^"]+)",\s*NANO_ICON_(\w+),', src)
out = ["// Gerado por tools/gen_models.py de fx_models.c (DrD85/nano-cortex-controller, MIT, commit 7e19f2a). Não editar.",
       "// tipo (valor que a Nano usa nos campos 48-52 do estado) -> [nome, categoria]",
       "export const FX_MODELS = {"]
for t, name, icon in rows:
    out.append(f'  {t}: ["{name}", "{KIND[icon]}"],')
out.append("};")
print("\n".join(out))
