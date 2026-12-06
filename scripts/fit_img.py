# Uso: python scripts/fit_img.py <origen.png> <slug>  -> public/productos/<slug>.jpg (cuadrado 320, fondo blanco, sin margenes sobrantes)
import sys
from PIL import Image, ImageChops
src, slug = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
if len(sys.argv) > 3:
    f = [float(v) for v in sys.argv[3].split(',')]
    im = im.crop((int(f[0]*im.width), int(f[1]*im.height), int(f[2]*im.width), int(f[3]*im.height)))
bg = Image.new('RGB', im.size, im.getpixel((2, 2)))
bbox = ImageChops.difference(im, bg).point(lambda v: 255 if v > 24 else 0).getbbox()
if bbox:
    pad = int(max(bbox[2]-bbox[0], bbox[3]-bbox[1]) * 0.06)
    im = im.crop((max(0,bbox[0]-pad), max(0,bbox[1]-pad), min(im.width,bbox[2]+pad), min(im.height,bbox[3]+pad)))
side = max(im.size)
canvas = Image.new('RGB', (side, side), im.getpixel((2, 2)))
canvas.paste(im, ((side-im.width)//2, (side-im.height)//2))
canvas.resize((320, 320), Image.LANCZOS).save(f'public/productos/{slug}.jpg', quality=85)
print('ok', slug)
