import { executeQuery } from './db';
import { encryptData, decryptData } from './crypto';

// Enlaces públicos para clientas (sin login): portal de rutina, historia clínica y reservas.
// Mismo criterio que el puente de fotos: tablas SIN prefijo de licencia (la clienta no tiene sesión) y un
// token aleatorio e impredecible por enlace. Los datos personales que la clienta envía (historia clínica,
// nombre/teléfono de una reserva) se guardan CIFRADOS con la misma clave que ya usa la app para pacientes.

export type PublicKind = 'routine' | 'intake' | 'booking';
const LINKS = 'public_links';
const RESP = 'public_responses';

let ready = false;
async function ensureTables() {
  if (ready) return;
  await executeQuery(`CREATE TABLE IF NOT EXISTS ${LINKS} (token TEXT PRIMARY KEY, kind TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT)`);
  await executeQuery(`CREATE TABLE IF NOT EXISTS ${RESP} (id TEXT PRIMARY KEY, token TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, consumed INTEGER DEFAULT 0)`);
  ready = true;
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function publicUrl(param: 'routine' | 'intake' | 'book', token: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL || '/'}`;
  return `${base}?${param}=${encodeURIComponent(token)}`;
}

export async function publishPublicLink(kind: PublicKind, payload: unknown, token: string = newToken(), ttlDays = 365): Promise<string> {
  await ensureTables();
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 86400000).toISOString();
  await executeQuery(
    `INSERT INTO ${LINKS} (token, kind, payload, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(token) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at, expires_at = excluded.expires_at`,
    [token, kind, JSON.stringify(payload), now.toISOString(), now.toISOString(), expires]
  );
  return token;
}

export async function fetchPublicLink<T = any>(token: string, kind: PublicKind): Promise<T | null> {
  try {
    await ensureTables();
    const res = await executeQuery(`SELECT payload, expires_at FROM ${LINKS} WHERE token = ? AND kind = ?`, [token, kind]);
    if (!res.rows.length) return null;
    const row: any = res.rows[0];
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;
    return JSON.parse(row.payload) as T;
  } catch (e) {
    console.warn('No se pudo leer el enlace público:', e);
    return null;
  }
}

export async function deletePublicLink(token: string): Promise<void> {
  try {
    await ensureTables();
    await executeQuery(`DELETE FROM ${LINKS} WHERE token = ?`, [token]);
    await executeQuery(`DELETE FROM ${RESP} WHERE token = ?`, [token]);
  } catch (e) { /* best-effort */ }
}

// `respKind` distingue el tipo de respuesta dentro de un enlace: 'intake', 'booking' (con datos personales,
// cifrado), 'slot' (solo horario ocupado, sin datos personales; lo lee la página pública) y 'adherence'.
export async function submitPublicResponse(token: string, respKind: string, data: unknown, opts: { encrypt?: boolean; id?: string } = {}): Promise<string> {
  await ensureTables();
  const id = opts.id || newToken();
  const raw = JSON.stringify(data);
  const stored = opts.encrypt ? await encryptData(raw) : raw;
  await executeQuery(
    `INSERT INTO ${RESP} (id, token, kind, data, created_at, consumed) VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, created_at = excluded.created_at`,
    [id, token, `${respKind}${opts.encrypt ? ':enc' : ''}`, stored, new Date().toISOString()]
  );
  return id;
}

export interface PublicResponse<T = any> { id: string; data: T; createdAt: string; consumed: boolean }

export async function fetchPublicResponses<T = any>(token: string, respKind: string, includeConsumed = false): Promise<PublicResponse<T>[]> {
  try {
    await ensureTables();
    const res = await executeQuery(
      `SELECT id, kind, data, created_at, consumed FROM ${RESP} WHERE token = ? AND (kind = ? OR kind = ?) ${includeConsumed ? '' : 'AND consumed = 0'} ORDER BY created_at ASC`,
      [token, respKind, `${respKind}:enc`]
    );
    const out: PublicResponse<T>[] = [];
    for (const r of res.rows as any[]) {
      try {
        const raw = String(r.kind).endsWith(':enc') ? await decryptData(r.data) : r.data;
        out.push({ id: r.id, data: JSON.parse(raw), createdAt: r.created_at, consumed: !!r.consumed });
      } catch (e) { /* respuesta ilegible: se omite */ }
    }
    return out;
  } catch (e) {
    return [];
  }
}

export async function markPublicResponseConsumed(id: string): Promise<void> {
  try { await executeQuery(`UPDATE ${RESP} SET consumed = 1 WHERE id = ?`, [id]); } catch (e) { /* best-effort */ }
}

export async function deletePublicResponse(id: string): Promise<void> {
  try { await executeQuery(`DELETE FROM ${RESP} WHERE id = ?`, [id]); } catch (e) { /* best-effort */ }
}
