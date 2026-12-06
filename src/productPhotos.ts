import { markSettingChanged } from './syncedSettings';

// Fotos de producto (miniaturas) para el constructor de rutinas, el portal de la clienta y el PDF.
// El catálogo no tiene imagen, así que se guardan aparte por id de producto (JPEG chico, se sincroniza).
const LS_PHOTOS = 'dermatique_product_photos';

export function readPhotos(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(LS_PHOTOS) || '{}') || {}; } catch (e) { return {}; }
}
export function savePhoto(productId: string, dataUrl: string | null) {
  const all = readPhotos();
  if (dataUrl) all[productId] = dataUrl; else delete all[productId];
  try { localStorage.setItem(LS_PHOTOS, JSON.stringify(all)); } catch (e) { throw new Error('No hay espacio para guardar más fotos.'); }
  markSettingChanged('product_photos');
}
export function fileToThumb(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Imagen no válida.'));
      img.onload = () => {
        const scale = Math.min(1, size / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        const ctx = c.getContext('2d');
        if (ctx) { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); }
        resolve(c.toDataURL('image/jpeg', 0.7));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

// Fotos incluidas en el proyecto (public/productos/<nombre-del-producto>.jpg). Se buscan por el nombre del
// producto, sin acentos y con guiones. Si no hay archivo, el producto simplemente queda sin foto.
export function slugifyProduct(name: string): string {
  return (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
const bundledCache = new Map<string, string | null>();
async function fetchBundled(name: string): Promise<string | null> {
  const slug = slugifyProduct(name);
  if (!slug) return null;
  if (bundledCache.has(slug)) return bundledCache.get(slug)!;
  let out: string | null = null;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}productos/${slug}.jpg`);
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.startsWith('image/')) {
      const blob = await res.blob();
      out = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error('lectura'));
        r.readAsDataURL(blob);
      });
    }
  } catch (e) { out = null; }
  bundledCache.set(slug, out);
  return out;
}
export async function loadBundledPhotos(products: { id: string; name: string }[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(products.map(async (p) => { const d = await fetchBundled(p.name); if (d) out[p.id] = d; }));
  return out;
}
