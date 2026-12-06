# Uso: python scripts/fit_batch.py slug=sufijo slug=sufijo ...   (sufijo = ultimos caracteres del nombre del PNG de la captura)
import sys, glob, subprocess
D = 'C:/Users/Lenovo/.claude/projects/C--Users-Lenovo-Downloads-Selector-de-Cosm-ticos/8b37cb5f-564a-4f81-853c-5f27c75f5a37/tool-results'
for a in sys.argv[1:]:
    slug, rest = a.split('=')
    suf, _, crop = rest.partition(':')
    m = glob.glob(f'{D}/mcp-claude-in-chrome-blob-*-{suf}.png')
    if not m: print('FALTA', slug); continue
    subprocess.run([sys.executable, 'scripts/fit_img.py', m[0], slug] + ([crop] if crop else []), check=True)
