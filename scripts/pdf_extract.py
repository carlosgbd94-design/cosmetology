# Extrae fotos de producto desde catalogos PDF. Uso: python scripts/pdf_extract.py <pdf> <carpeta_salida>
# Para cada pagina cuyo texto contiene el nombre de un producto del catalogo sin foto, guarda la imagen incrustada mas grande
# (sin fondos a pagina completa) como <slug>__p<pagina>.png para revisarla antes de pasarla a public/productos.
import sys, os, re, json, unicodedata, pymupdf as fitz
from PIL import Image
pdf, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
def norm(s):
    s = unicodedata.normalize('NFD', s); s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()
GEN = {'fluido','locion','crema','mascarilla','gel','peeling','ampolleta','vial','plastic','mask','tratamiento','reparador','de','con','la','el','y','shampoo','aceite'}
def key(i):
    toks = [w for w in norm(re.sub(r'\(.*?\)', '', i['name'])).split() if w not in GEN]
    return ' '.join(toks) if (len(toks) >= 1 and os.environ.get('RELAX')) else norm(re.sub(r'\(.*?\)', '', i['name']))
items = json.load(open('C:/Users/Lenovo/AppData/Local/Temp/claude/s/305250649808/scratchpad/list.json', encoding='utf-8'))['items']
have = {f[:-4] for f in os.listdir('C:/Users/Lenovo/Downloads/Selector de Cosméticos/public/productos')}
items = [i for i in items if i['slug'] not in have]
d = fitz.open(pdf)
n = 0
for pno, page in enumerate(d):
    t = ' ' + norm(page.get_text()) + ' '
    hits = [i for i in items if len(key(i)) >= 4 and (' ' + key(i) + ' ') in t]
    if not hits: continue
    pw, ph = page.rect.width, page.rect.height
    cands = []
    for info in page.get_image_info(xrefs=True):
        x0, y0, x1, y1 = info['bbox']; w, h = x1 - x0, y1 - y0
        if w > pw * 0.85 and h > ph * 0.85: continue   # fondo
        if info.get('width', 0) < 200 or info.get('height', 0) < 200: continue
        cands.append((info['width'] * info['height'], info['xref'], info['bbox']))
    if not cands: continue
    cands.sort(reverse=True)
    for k, (sz, xref, bbox) in enumerate(cands[:3]):
        r = fitz.Rect(bbox) & page.rect
        pix = page.get_pixmap(matrix=fitz.Matrix(2.5, 2.5), clip=r, alpha=False)
        img = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
        for h in hits[:3]:
            img.save(f"{out}/{h['slug']}__p{pno+1}_{k}.png"); n += 1
print(os.path.basename(pdf), 'imagenes candidatas:', n)
