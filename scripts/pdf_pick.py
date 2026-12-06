# Uso: python scripts/pdf_pick.py <carpeta_candidatas> slug=archivo[:m] ...   (m = borrar icono decorativo abajo-izquierda)
import sys, os
from PIL import Image, ImageDraw, ImageChops
D = sys.argv[1]
for a in sys.argv[2:]:
    slug, rest = a.split('=')
    f, _, m = rest.partition(':')
    im = Image.open(f'{D}/{f}.png').convert('RGB')
    if m:
        d = ImageDraw.Draw(im); d.rectangle((0, int(im.height*0.58), int(im.width*0.3), im.height), fill='white')
    bg = Image.new('RGB', im.size, 'white')
    bbox = ImageChops.difference(im, bg).point(lambda v: 255 if v > 24 else 0).getbbox()
    if bbox:
        pad = int(max(bbox[2]-bbox[0], bbox[3]-bbox[1]) * 0.06)
        im = im.crop((max(0, bbox[0]-pad), max(0, bbox[1]-pad), min(im.width, bbox[2]+pad), min(im.height, bbox[3]+pad)))
    side = max(im.size); c = Image.new('RGB', (side, side), 'white')
    c.paste(im, ((side-im.width)//2, (side-im.height)//2))
    c.resize((320, 320), Image.LANCZOS).save(f'public/productos/{slug}.jpg', quality=88)
    print('ok', slug)
