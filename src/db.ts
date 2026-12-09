import Dexie, { type Table } from 'dexie';
import { Patient, Anamnesis, Product, Consultation, ConsultationStep, Prescription } from './types';
import { encryptData } from './crypto';
import { assertWritable, isXarixuriEmail } from './account';

// Configuración de Turso: se toma exclusivamente de variables de entorno (nunca hardcodeada en el
// código fuente). En local, defínelas en .env; en el despliegue, como secretos de GitHub Actions.
const TURSO_URL = import.meta.env.VITE_LIBSQL_DB_URL || '';
const TURSO_TOKEN = import.meta.env.VITE_LIBSQL_DB_TOKEN || '';

if (!TURSO_URL || !TURSO_TOKEN) {
  console.warn('VITE_LIBSQL_DB_URL / VITE_LIBSQL_DB_TOKEN no están configuradas. La app funcionará solo con datos locales hasta que se configuren.');
}

// Local Dexie Database v6 setup
class LocalClinicalDB extends Dexie {
  patients!: Table<Patient, string>;
  anamnesis!: Table<Anamnesis, string>;
  products!: Table<Product, string>;
  consultations!: Table<Consultation, string>;
  consultation_steps!: Table<ConsultationStep, string>;
  prescriptions!: Table<Prescription, string>;

  constructor() {
    super('DermatiqueClinicalDB_v7');
    this.version(7).stores({
      patients: 'id, emailHashed',
      anamnesis: 'id, patientId',
      products: 'id, sku',
      consultations: 'id, patientId, visitDate',
      consultation_steps: 'id, consultationId, stepOrder',
      prescriptions: 'id, consultationId, productId'
    });
  }
}

export const db = new LocalClinicalDB();

// Modo solo lectura (prueba vencida): todas las escrituras locales pasan por estos ganchos.
for (const t of [db.patients, db.anamnesis, db.products, db.consultations, db.consultation_steps, db.prescriptions] as Table<any, string>[]) {
  t.hook('creating', () => { assertWritable(); });
  t.hook('updating', () => { assertWritable(); });
  t.hook('deleting', () => { assertWritable(); });
}

const isWriteSql = (sql: string) => /^\s*(insert|update|delete|replace|drop|alter)\b/i.test(sql);

// --- Turso Hrana-over-HTTP Decoder & Encoder ---
function encodeValue(v: any): any {
  if (v === null || v === undefined) return { type: "null" };
  if (typeof v === 'number') {
    if (Number.isInteger(v)) {
      return { type: "integer", value: String(v) };
    }
    return { type: "float", value: v };
  }
  return { type: "text", value: String(v) };
}

function decodeValue(v: any): any {
  if (!v || v.type === 'null') return null;
  if (v.type === 'integer') return Number(v.value);
  if (v.type === 'float') return Number(v.value);
  return v.value;
}

function decodeResultSet(result: any): any[] {
  const columns = result.cols.map((c: any) => c.name);
  return result.rows.map((row: any) => {
    const obj: any = {};
    row.forEach((val: any, idx: number) => {
      obj[columns[idx]] = decodeValue(val);
    });
    return obj;
  });
}

// Clave maestra de respaldo offline: viene de una variable de entorno (nunca hardcodeada en el
// código fuente público). En local, defínela en .env; en el despliegue, como secreto de GitHub Actions.
// Fuente única: App.tsx importa esta misma constante para la pantalla de inicio de sesión.
export const MASTER_LICENSE_KEY = (import.meta.env.VITE_MASTER_LICENSE_KEY || '').trim().toUpperCase();

// Multi-Tenant Dynamic Table Helper
export function getActiveLicensePrefix(): string {
  const token = (localStorage.getItem('dermatique_license_token') || '').trim().toUpperCase();
  if (!token || (!!MASTER_LICENSE_KEY && token === MASTER_LICENSE_KEY) || isXarixuriEmail()) {
    return ''; // Master tables without prefix (products, patients, consultations, etc.)
  }
  // Sanitize license token into a valid SQLite table prefix
  const cleanId = token.replace(/[^A-Z0-9]/g, '_').toLowerCase();
  return `usr_${cleanId}_`;
}

// Los datos locales (Dexie) NO están separados por licencia, pero las tablas remotas sí. Ahora que la
// sincronización también SUBE lo que hay en local, si en este navegador se activara otra licencia, los
// pacientes y el catálogo de la anterior se copiarían a las tablas de la nueva (fuga entre clientes).
// Se registra de qué licencia son los datos locales; si cambia, no se sincroniza.
const DATA_OWNER_KEY = 'dermatique_local_data_owner';
export function localDataBelongsToActiveLicense(): boolean {
  const current = getActiveLicensePrefix() || 'master';
  try {
    const owner = localStorage.getItem(DATA_OWNER_KEY);
    if (!owner) {
      localStorage.setItem(DATA_OWNER_KEY, current);
      return true;
    }
    // La cuenta propietaria llegó a entrar con sus propias tablas vacías: ese navegador quedó marcado
    // con su prefijo y hay que devolverlo a las maestras (solo si la marca es la de SU propia clave).
    if (owner !== current && isXarixuriEmail()) {
      const token = (localStorage.getItem('dermatique_license_token') || '').trim().toUpperCase();
      if (owner === `usr_${token.replace(/[^A-Z0-9]/g, '_').toLowerCase()}_`) {
        localStorage.setItem(DATA_OWNER_KEY, current);
        return true;
      }
    }
    return owner === current;
  } catch (e) {
    return true;
  }
}

export function getTableName(baseName: string): string {
  const prefix = getActiveLicensePrefix();
  return prefix ? `${prefix}${baseName}` : baseName;
}

export async function executeQuery(sql: string, args: any[] = []): Promise<{ rows: any[]; lastInsertRowid: any }> {
  if (isWriteSql(sql)) assertWritable();
  const hranaArgs = args.map(encodeValue);
  
  const response = await fetch(`${TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${TURSO_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      requests: [
        {
          type: "execute",
          stmt: { sql, args: hranaArgs }
        },
        {
          type: "close"
        }
      ]
    })
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Turso HTTP Error: ${response.status} - ${errorText}`);
  }
  
  const data = await response.json();
  const res = data.results[0];
  
  if (res.type === 'error') {
    throw new Error(res.error.message);
  }
  
  const execResult = res.response.result;
  
  return {
    rows: decodeResultSet(execResult),
    lastInsertRowid: execResult.last_insert_rowid || null
  };
}

export async function executeBatch(statements: { sql: string; args?: any[] }[]): Promise<any> {
  if (statements.some(st => isWriteSql(st.sql))) assertWritable();
  const requests = statements.map(stmt => ({
    type: "execute",
    stmt: {
      sql: stmt.sql,
      args: (stmt.args || []).map(encodeValue)
    }
  }));
  requests.push({ type: "close" });

  const response = await fetch(`${TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${TURSO_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ requests })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Turso HTTP Batch Error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  
  for (const res of data.results) {
    if (res.type === 'error') {
      throw new Error(res.error.message);
    }
  }
  return data.results;
}

// Guarda uno o varios productos local y remotamente en un solo lugar. Antes esta lógica estaba
// duplicada en varios sitios de App.tsx (alta/edición manual, importación masiva), cada una con su
// propia lista de columnas ligeramente distinta — la importación masiva, por ejemplo, nunca escribía
// product_type. Local primero (para que la app funcione sin conexión), remoto es best-effort.
// `onlyIfNewer`: para empujes de sincronización en segundo plano. El UPDATE solo se aplica si lo que
// se envía es MÁS NUEVO que lo que ya hay en el servidor, así una copia vieja nunca pisa una edición
// más reciente hecha desde otro dispositivo/navegador. Las ediciones explícitas del usuario
// (formulario, importación) usan el upsert incondicional: lo que acaba de guardar debe ganar.
const PRODUCT_UPSERT_SQL_TABLE = (tbl: string, onlyIfNewer = false) => `
  INSERT INTO ${tbl} (id, sku, name, brand_line, product_type, active_ingredients, physiological_actions, retail_price, is_professional_use, skin_biotypes, stock_quantity, cost_price, reorder_point, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    sku = excluded.sku,
    name = excluded.name,
    brand_line = excluded.brand_line,
    product_type = excluded.product_type,
    active_ingredients = excluded.active_ingredients,
    physiological_actions = excluded.physiological_actions,
    retail_price = excluded.retail_price,
    is_professional_use = excluded.is_professional_use,
    skin_biotypes = excluded.skin_biotypes,
    stock_quantity = excluded.stock_quantity,
    cost_price = excluded.cost_price,
    reorder_point = excluded.reorder_point,
    updated_at = excluded.updated_at
  ${onlyIfNewer ? `WHERE excluded.updated_at > COALESCE(${tbl}.updated_at, '')` : ''}
`;

// updated_at se estampa aquí (una sola vez, no en cada llamador) para que el mismo valor viaje
// idéntico al registro local (Dexie) y al remoto (Turso): así bootstrapSystem puede comparar
// "¿quién es más nuevo?" en vez de asumir siempre que el remoto gana, que era lo que borraba
// ediciones locales (tipo/formato, precio, stock) cuando el push remoto de una sesión anterior
// había fallado silenciosamente y el pull de la sesión siguiente traía el dato remoto viejo.
// Solo estampa si el producto no trae ya un updatedAt: una edición real (formulario, importación)
// nunca lo trae, así que se estampa con el momento del cambio. Un simple re-empuje de sincronización
// (bootstrap reintentando subir lo que ya hay en Dexie) sí lo trae, y debe conservarlo tal cual —
// si lo reestampáramos con "ahora" en cada arranque, perderíamos la fecha real de la última edición
// y la comparación del pull ya no podría distinguir "esto es más nuevo" de "esto solo se reenvió".
function stampProduct(product: Product): Product {
  return product.updatedAt ? product : { ...product, updatedAt: new Date().toISOString() };
}

function productUpsertArgs(product: Product): any[] {
  return [
    product.id,
    product.sku,
    product.name,
    product.brandLine,
    product.productType || null,
    product.activeIngredients,
    product.physiologicalActions,
    product.retailPrice,
    typeof product.isProfessionalUse === 'boolean' ? (product.isProfessionalUse ? 1 : 0) : Number(product.isProfessionalUse),
    product.skinBiotypes || '[]',
    product.stockQuantity ?? null,
    product.costPrice ?? null,
    product.reorderPoint ?? null,
    product.updatedAt || new Date().toISOString()
  ];
}

// Catálogo de "Tipo de Producto / Formato": antes un tipo nuevo escrito en el formulario solo
// vivía dentro del producto que lo usaba (se derivaba de `products` en memoria), así que si ese
// producto se borraba, se editaba a otro tipo, o el usuario cancelaba el formulario sin guardar,
// el tipo "agregado" desaparecía del desplegable como si nunca hubiera existido. Esta tabla lo
// guarda como entidad propia, independiente de qué productos existan.
export async function fetchCustomProductTypes(): Promise<string[]> {
  if (!navigator.onLine) return [];
  try {
    const tbl = getTableName('product_types');
    const res = await executeQuery(`SELECT name FROM ${tbl} ORDER BY name`);
    return (res.rows || []).map((r: any) => String(r.name)).filter(Boolean);
  } catch (e) {
    return [];
  }
}

export async function saveCustomProductType(name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed || !navigator.onLine) return;
  try {
    const tbl = getTableName('product_types');
    await executeQuery(`INSERT OR IGNORE INTO ${tbl} (name) VALUES (?)`, [trimmed]);
  } catch (e) {
    console.warn('Fallo temporal al guardar tipo de producto en Turso, guardado local completado:', e);
  }
}

// El SKU es UNIQUE en Turso pero Dexie solo lo indexa, así que localmente se podían crear duplicados
// y el empuje remoto fallaba con "UNIQUE constraint failed: products.sku" (el producto quedaba solo
// en este dispositivo y nunca se sincronizaba). Ahora se detecta ANTES de guardar.
export class DuplicateSkuError extends Error {
  sku: string;
  conflictName: string;
  constructor(sku: string, conflictName: string) {
    super(`El SKU "${sku}" ya está en uso por el producto "${conflictName}".`);
    this.name = 'DuplicateSkuError';
    this.sku = sku;
    this.conflictName = conflictName;
  }
}

async function fetchRemoteSkuMap(): Promise<Map<string, { id: string; name: string }>> {
  const map = new Map<string, { id: string; name: string }>();
  if (!navigator.onLine) return map;
  try {
    const res = await executeQuery(`SELECT id, sku, name FROM ${getTableName('products')}`);
    for (const r of res.rows || []) map.set(String(r.sku), { id: String(r.id), name: String(r.name) });
  } catch (e) {
    // Sin servidor no hay forma de validar contra remoto; se valida solo contra lo local.
  }
  return map;
}

async function findSkuConflict(product: Pick<Product, 'id' | 'sku'>): Promise<string | null> {
  const local = await db.products.where('sku').equals(product.sku).filter(p => p.id !== product.id).first();
  if (local) return local.name;
  if (!navigator.onLine) return null;
  try {
    const res = await executeQuery(
      `SELECT name FROM ${getTableName('products')} WHERE sku = ? AND id <> ? LIMIT 1`,
      [product.sku, product.id]
    );
    return res.rows?.[0] ? String(res.rows[0].name) : null;
  } catch (e) {
    return null;
  }
}

function suffixedSku(base: string, taken: (sku: string) => boolean): string {
  let n = 2;
  while (taken(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

// SKU autogenerado que garantiza no chocar con ninguno existente (local o remoto).
export async function generateUniqueSku(): Promise<string> {
  const remote = await fetchRemoteSkuMap();
  for (let i = 0; i < 50; i++) {
    const sku = `SKU-${Math.floor(Math.random() * 1000000).toString().padStart(6, '0')}`;
    if (!remote.has(sku) && !(await db.products.where('sku').equals(sku).first())) return sku;
  }
  return `SKU-${Date.now()}`;
}

// El id también debe ser único: un upsert por id con un id repetido SOBRESCRIBE otro producto.
export async function generateUniqueProductId(): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const id = `PROD-${Math.floor(Math.random() * 1000000).toString().padStart(6, '0')}`;
    if (!(await db.products.get(id))) return id;
  }
  return `PROD-${Date.now()}`;
}

// Devuelve si el producto quedó también sincronizado en Turso (true) o si por ahora solo vive en
// Dexie -offline o error de red- (false). Antes esto era un `Promise<void>` que tragaba el error
// remoto en silencio: la UI mostraba "guardado exitosamente" aunque el cambio nunca saliera de este
// dispositivo, y si Dexie se perdía (caché borrada, otro dispositivo/navegador) antes de que algo
// reintentara ese push, el catálogo remoto se quedaba con el valor viejo — el reporte recurrente de
// "los cambios del catálogo no se guardan". El valor de retorno deja que la UI avise cuándo pasó esto.
export async function saveProduct(product: Product): Promise<boolean> {
  const conflictName = await findSkuConflict(product);
  if (conflictName) throw new DuplicateSkuError(product.sku, conflictName);

  const stamped = stampProduct(product);
  await db.products.put(stamped);

  if (!navigator.onLine) return false;
  try {
    const tblProducts = getTableName('products');
    await executeQuery(PRODUCT_UPSERT_SQL_TABLE(tblProducts), productUpsertArgs(stamped));
    return true;
  } catch (remoteErr) {
    console.warn('Fallo temporal al guardar producto en Turso, guardado local completado:', remoteErr);
    return false;
  }
}

// Variante en lote para importaciones masivas: un solo request agrupado en vez de N idas y vueltas
// de red secuenciales (el mismo problema de rendimiento que ya se corrigió en la sincronización).
export async function saveProducts(products: Product[]): Promise<boolean> {
  // Las importaciones traen SKUs repetidos entre sí o ya existentes (p. ej. "SKU-3" de una carga
  // anterior): en vez de fallar o pisar, se les agrega un sufijo para que todos entren.
  const takenBy = new Map<string, string>();
  for (const [sku, r] of await fetchRemoteSkuMap()) takenBy.set(sku, r.id);
  for (const lp of await db.products.toArray()) takenBy.set(lp.sku, lp.id);
  const uniqueProducts = products.map(p => {
    let sku = p.sku;
    const owner = takenBy.get(sku);
    if (owner !== undefined && owner !== p.id) {
      sku = suffixedSku(p.sku, c => takenBy.has(c));
    }
    takenBy.set(sku, p.id);
    return sku === p.sku ? p : { ...p, sku };
  });
  const stamped = uniqueProducts.map(stampProduct);
  for (const p of stamped) {
    await db.products.put(p);
  }

  if (!navigator.onLine || stamped.length === 0) return false;
  try {
    const tblProducts = getTableName('products');
    await executeBatch(stamped.map(p => ({ sql: PRODUCT_UPSERT_SQL_TABLE(tblProducts), args: productUpsertArgs(p) })));
    return true;
  } catch (remoteErr) {
    console.warn('Fallo temporal al guardar productos en Turso, guardado local completado:', remoteErr);
    return false;
  }
}

// Turso guarda CURRENT_TIMESTAMP como "AAAA-MM-DD HH:MM:SS" (UTC, sin zona); el cliente usa ISO.
// Se normalizan ambos para poder comparar "¿cuál es más nuevo?".
export function parseTimestamp(value?: string | null): number {
  if (!value) return 0;
  const v = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? 0 : t;
}

// Sincronización bidireccional del catálogo al iniciar la app: gana SIEMPRE el más reciente
// (por updatedAt / updated_at), en ambos sentidos.
//
// Antes, bootstrapSystem primero EMPUJABA todo el catálogo local al servidor con un upsert
// incondicional -y estampando "ahora" a los productos sin fecha- y solo después halaba el remoto.
// Con dos navegadores/dispositivos (o cualquier copia local vieja) eso destruía las ediciones:
// el equipo con la copia vieja, al abrir la app, sobrescribía en el servidor el SKU, nombre, tipo,
// activos, etc. ya editados desde el otro, dejándolos con la fecha más nueva; el equipo que sí había
// editado los recibía de vuelta en su siguiente arranque. Resultado: "editas, cierras el navegador,
// vuelves a entrar y regresan los parámetros originales" (solo en productos ya existentes; los
// nuevos no tienen una copia vieja que los pise).
//
// Ahora: solo se sube un producto local si (a) no existe en el servidor (creado sin conexión) o
// (b) tiene un updatedAt real MÁS NUEVO que el del servidor. Un producto sin updatedAt propio
// nunca se considera "más nuevo": se queda con lo que diga el servidor.
export async function syncProductsWithRemote(): Promise<void> {
  const tblProducts = getTableName('products');
  const remote = await executeQuery(
    `SELECT id, sku, name, brand_line, product_type, active_ingredients, physiological_actions, retail_price, is_professional_use, skin_biotypes, stock_quantity, cost_price, reorder_point, updated_at FROM ${tblProducts}`
  );
  const remoteRows: any[] = remote.rows || [];
  const remoteById = new Map<string, any>(remoteRows.map(r => [r.id, r]));
  const localProducts = await db.products.toArray();
  const localById = new Map<string, Product>(localProducts.map(p => [p.id, p]));

  const toPush: Product[] = [];
  for (const p of localProducts) {
    const r = remoteById.get(p.id);
    if (!r) {
      toPush.push(stampProduct(p));
    } else if (parseTimestamp(p.updatedAt) > parseTimestamp(r.updated_at)) {
      toPush.push(p);
    }
  }

  // Un SKU local que ya pertenece a OTRO producto en el servidor haría fallar el empuje (UNIQUE) y
  // bloquearía para siempre la sincronización de ese producto: se le agrega un sufijo y se corrige
  // también la copia local.
  const takenBy = new Map<string, string>(remoteRows.map(r => [String(r.sku), String(r.id)]));
  for (let i = 0; i < toPush.length; i++) {
    const p = toPush[i];
    const owner = takenBy.get(p.sku);
    if (owner !== undefined && owner !== p.id) {
      const fixed = { ...p, sku: suffixedSku(p.sku, c => takenBy.has(c)) };
      await db.products.put(fixed);
      toPush[i] = fixed;
      localById.set(fixed.id, fixed);
    }
    takenBy.set(toPush[i].sku, p.id);
  }

  const chunkSize = 50;
  for (let i = 0; i < toPush.length; i += chunkSize) {
    const chunk = toPush.slice(i, i + chunkSize);
    try {
      await executeBatch(chunk.map(p => ({ sql: PRODUCT_UPSERT_SQL_TABLE(tblProducts, true), args: productUpsertArgs(p) })));
      for (const p of chunk) {
        if (p.updatedAt && localById.get(p.id)?.updatedAt !== p.updatedAt) await db.products.put(p);
      }
    } catch (batchErr) {
      console.warn('Fallo al subir cambios pendientes del catálogo; se reintentará en la próxima sincronización:', batchErr);
    }
  }

  for (const r of remoteRows) {
    const local = localById.get(r.id);
    if (local && parseTimestamp(local.updatedAt) > parseTimestamp(r.updated_at)) continue; // lo local es más nuevo
    await db.products.put({
      id: r.id,
      sku: r.sku,
      name: r.name,
      brandLine: r.brand_line,
      productType: r.product_type || undefined,
      activeIngredients: r.active_ingredients,
      physiologicalActions: r.physiological_actions,
      retailPrice: Number(r.retail_price),
      isProfessionalUse: Number(r.is_professional_use),
      skinBiotypes: r.skin_biotypes || '[]',
      stockQuantity: r.stock_quantity !== null && r.stock_quantity !== undefined ? Number(r.stock_quantity) : undefined,
      costPrice: r.cost_price !== null && r.cost_price !== undefined ? Number(r.cost_price) : undefined,
      reorderPoint: r.reorder_point !== null && r.reorder_point !== undefined ? Number(r.reorder_point) : undefined,
      updatedAt: r.updated_at || undefined
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Datos clínicos (pacientes, anamnesis, consultas, pasos y prescripciones)
// ---------------------------------------------------------------------------------------------

// Id único y no adivinable para registros nuevos. Antes los pacientes usaban "P-####" y las consultas
// "C-AAAA-####" con 4 dígitos al azar: con unos cientos de registros, dos podían coincidir y el
// guardado (un upsert por id) SOBRESCRIBÍA en silencio el expediente de OTRO paciente/consulta.
export function newId(prefix: string): string {
  const c: any = (globalThis as any).crypto;
  const uuid: string = c && typeof c.randomUUID === 'function'
    ? c.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${uuid}`;
}

// Ejecuta varias sentencias de forma ATÓMICA en Turso: o se aplican todas o no se aplica ninguna.
// El esquema anterior (BEGIN ... COMMIT dentro de un pipeline normal) no lo garantizaba: si una
// sentencia fallaba, las demás -incluido el COMMIT- se ejecutaban igual y quedaba un guardado a medias.
// Aquí cada paso depende de que el anterior haya salido bien y, si algo falla, se hace ROLLBACK.
export async function executeAtomic(statements: { sql: string; args?: any[] }[]): Promise<void> {
  const steps: any[] = [{ stmt: { sql: 'BEGIN' } }];
  for (const st of statements) {
    steps.push({
      stmt: { sql: st.sql, args: (st.args || []).map(encodeValue) },
      condition: { type: 'ok', step: steps.length - 1 }
    });
  }
  const lastStatement = steps.length - 1;
  steps.push({ stmt: { sql: 'COMMIT' }, condition: { type: 'ok', step: lastStatement } });
  const commitIdx = steps.length - 1;
  steps.push({ stmt: { sql: 'ROLLBACK' }, condition: { type: 'not', cond: { type: 'ok', step: commitIdx } } });

  const response = await fetch(`${TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'batch', batch: { steps } }, { type: 'close' }] })
  });
  if (!response.ok) {
    throw new Error(`Turso HTTP Atomic Error: ${response.status} - ${await response.text()}`);
  }
  const data = await response.json();
  const res = data.results[0];
  if (res.type === 'error') throw new Error(res.error.message);

  const stepErrors: any[] = res.response?.result?.step_errors || [];
  const firstError = stepErrors.find((e, i) => e && i >= 1 && i <= lastStatement) || stepErrors[commitIdx];
  if (firstError) throw new Error(firstError.message);
  const stepResults: any[] = res.response?.result?.step_results || [];
  if (!stepResults[commitIdx]) throw new Error('La transacción remota no se confirmó (se revirtió).');
}

// --- Pacientes -------------------------------------------------------------------------------

export async function pushPatientRemote(patient: Patient): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const tblPatients = getTableName('patients');
    const firstNameEnc = await encryptData(patient.firstNameEncrypted);
    const lastNameEnc = await encryptData(patient.lastNameEncrypted);
    const phoneEnc = await encryptData(patient.phoneEncrypted);
    await executeQuery(
      `INSERT INTO ${tblPatients} (id, first_name_encrypted, last_name_encrypted, date_of_birth, email_hashed, phone_encrypted, updated_at, deleted_at, folio)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         folio = excluded.folio,
         first_name_encrypted = excluded.first_name_encrypted,
         last_name_encrypted = excluded.last_name_encrypted,
         date_of_birth = excluded.date_of_birth,
         email_hashed = excluded.email_hashed,
         phone_encrypted = excluded.phone_encrypted,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at`,
      [patient.id, firstNameEnc, lastNameEnc, patient.dateOfBirth, patient.emailHashed, phoneEnc, patient.updatedAt, patient.deletedAt || null, patient.folio || null]
    );
    return true;
  } catch (remoteErr) {
    console.warn('Fallo temporal al guardar paciente en Turso, guardado local completado:', remoteErr);
    return false;
  }
}

// --- Folio de expediente: [INICIALES]-[AÑO DE ALTA]-[CONSECUTIVO] ---------------------------------
// El id interno (llave de todas las tablas) no cambia; el folio es solo el identificador visible.

export function patientInitials(firstName: string, lastName: string): string {
  const words = `${firstName || ''} ${lastName || ''}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/\s+/).filter(w => /^[A-Za-z]/.test(w));
  return words.map(w => w[0].toUpperCase()).join('') || 'XX';
}

function folioParts(folio?: string): { year: string; seq: number } | null {
  const m = /^[A-Z]+-(\d{4})-(\d+)$/.exec(folio || '');
  return m ? { year: m[1], seq: parseInt(m[2], 10) } : null;
}

// Siguiente consecutivo del año, mirando también los pacientes en papelera para no reutilizar folios.
function nextFolioSeq(all: Patient[], year: string): number {
  let max = 0;
  for (const p of all) {
    const f = folioParts(p.folio);
    if (f && f.year === year && f.seq > max) max = f.seq;
  }
  return max + 1;
}

function buildFolio(p: Patient, year: string, seq: number): string {
  return `${patientInitials(p.firstNameEncrypted, p.lastNameEncrypted)}-${year}-${String(seq).padStart(4, '0')}`;
}

// Folio para un paciente nuevo (año de alta = año actual).
export async function folioForNewPatient(firstName: string, lastName: string): Promise<string> {
  const year = String(new Date().getFullYear());
  const seq = nextFolioSeq(await db.patients.toArray(), year);
  return buildFolio({ firstNameEncrypted: firstName, lastNameEncrypted: lastName } as Patient, year, seq);
}

// Asigna folio a los expedientes que aún no lo tienen, en orden de alta (más antiguos primero).
// Devuelve cuántos asignó. Los que ya tienen folio no se tocan.
export async function assignMissingFolios(): Promise<number> {
  const all = await db.patients.toArray();
  const missing = all.filter(p => !p.folio).sort((a, b) =>
    (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0) || a.id.localeCompare(b.id)
  );
  const next: Record<string, number> = {};
  for (const p of missing) {
    const ts = Date.parse(p.createdAt);
    const year = String(isNaN(ts) ? new Date().getFullYear() : new Date(ts).getFullYear());
    if (!(year in next)) next[year] = nextFolioSeq(all, year);
    const folio = buildFolio(p, year, next[year]++);
    await savePatient({ ...p, folio });
  }
  return missing.length;
}

// Guarda un paciente local y remotamente. Devuelve true si también quedó en Turso. La fecha de edición
// se estampa aquí y viaja idéntica al servidor, para que la sincronización pueda saber qué copia es
// la más reciente (antes se ignoraba y el servidor siempre pisaba lo local).
export async function savePatient(patient: Patient): Promise<boolean> {
  const stamped: Patient = { ...patient, updatedAt: new Date().toISOString() };
  await db.patients.put(stamped);
  return pushPatientRemote(stamped);
}

// Otro paciente (activo o en papelera) que ya usa este correo. El correo es único en Turso: si se
// repetía, el paciente quedaba solo en este dispositivo y nunca se sincronizaba.
export async function findPatientWithEmailHash(emailHashed: string, exceptId: string): Promise<Patient | undefined> {
  return db.patients.where('emailHashed').equals(emailHashed).filter(p => p.id !== exceptId).first();
}

export async function pushAnamnesisRemote(a: Anamnesis): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const tblAnamnesis = getTableName('anamnesis');
    await executeQuery(
      `INSERT INTO ${tblAnamnesis} (id, patient_id, medical_diagnosis, surgical_history, allergies_cosmetics, current_medications, lifestyle_metrics, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         medical_diagnosis = excluded.medical_diagnosis,
         surgical_history = excluded.surgical_history,
         allergies_cosmetics = excluded.allergies_cosmetics,
         current_medications = excluded.current_medications,
         lifestyle_metrics = excluded.lifestyle_metrics,
         updated_at = excluded.updated_at`,
      [a.id, a.patientId, a.medicalDiagnosis || null, a.surgicalHistory || null, a.allergiesCosmetics, a.currentMedications, a.lifestyleMetrics, a.updatedAt]
    );
    return true;
  } catch (remoteErr) {
    console.warn('Fallo temporal al guardar anamnesis en Turso, guardado local completado:', remoteErr);
    return false;
  }
}

export async function saveAnamnesis(anamnesis: Anamnesis): Promise<boolean> {
  const stamped: Anamnesis = { ...anamnesis, updatedAt: new Date().toISOString() };
  await db.anamnesis.put(stamped);
  return pushAnamnesisRemote(stamped);
}

// --- Consultas -------------------------------------------------------------------------------

// Sube una consulta completa (fila + pasos + prescripciones) de forma atómica, conservando su fecha
// de edición. Reemplaza por completo pasos y prescripciones remotos de esa consulta.
export async function pushConsultationRemote(
  consultation: Consultation,
  steps: ConsultationStep[],
  prescriptions: Prescription[]
): Promise<void> {
  const tblConsultations = getTableName('consultations');
  const tblSteps = getTableName('consultation_steps');
  const tblPrescriptions = getTableName('prescriptions');
  const stmts: { sql: string; args: any[] }[] = [];

  // UPSERT (no INSERT OR REPLACE): un REPLACE borra y reinserta la fila, así que cualquier
  // columna no listada (como created_at) vuelve a su DEFAULT y se pierde la fecha original.
  stmts.push({
    sql: `INSERT INTO ${tblConsultations} (id, patient_id, provider_id, visit_date, skin_biotype, fitzpatrick_scale, skin_conditions, medical_diagnosis, clinical_notes, state, allergies, medical_conditions, recommendations, consent_accepted, before_image_url, after_image_url, signature_data, updated_at, deleted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            patient_id = excluded.patient_id,
            provider_id = excluded.provider_id,
            visit_date = excluded.visit_date,
            skin_biotype = excluded.skin_biotype,
            fitzpatrick_scale = excluded.fitzpatrick_scale,
            skin_conditions = excluded.skin_conditions,
            medical_diagnosis = excluded.medical_diagnosis,
            clinical_notes = excluded.clinical_notes,
            state = excluded.state,
            allergies = excluded.allergies,
            medical_conditions = excluded.medical_conditions,
            recommendations = excluded.recommendations,
            consent_accepted = excluded.consent_accepted,
            before_image_url = excluded.before_image_url,
            after_image_url = excluded.after_image_url,
            signature_data = excluded.signature_data,
            updated_at = excluded.updated_at,
            deleted_at = excluded.deleted_at`,
    args: [
      consultation.id,
      consultation.patientId,
      consultation.providerId,
      consultation.visitDate,
      consultation.skinBiotype,
      consultation.fitzpatrickScale,
      consultation.skinConditions,
      consultation.medicalDiagnosis || null,
      consultation.clinicalNotes,
      consultation.state,
      consultation.allergies || null,
      consultation.medicalConditions || null,
      consultation.recommendations || null,
      consultation.consentAccepted ? 1 : 0,
      consultation.beforeImageUrl || null,
      consultation.afterImageUrl || null,
      consultation.signatureData || null,
      consultation.updatedAt || new Date().toISOString(),
      consultation.deletedAt || null
    ]
  });

  stmts.push({ sql: `DELETE FROM ${tblSteps} WHERE consultation_id = ?`, args: [consultation.id] });
  for (const step of steps) {
    stmts.push({
      sql: `INSERT INTO ${tblSteps} (id, consultation_id, step_order, step_name, product_id, custom_product_name, custom_brand, custom_active_ingredients, custom_actions, application_description, aparatology_settings)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        step.id,
        consultation.id,
        step.stepOrder,
        step.stepName,
        step.productId || null,
        step.customProductName || null,
        step.customBrand || null,
        step.customActiveIngredients || null,
        step.customActions || null,
        step.applicationDescription || null,
        step.aparatologySettings || null
      ]
    });
  }

  stmts.push({ sql: `DELETE FROM ${tblPrescriptions} WHERE consultation_id = ?`, args: [consultation.id] });
  for (const pres of prescriptions) {
    stmts.push({
      sql: `INSERT INTO ${tblPrescriptions} (id, consultation_id, product_id, time_of_day, dosage_instructions, application_frequency, step_name, custom_product_name, custom_brand, custom_active_ingredients, custom_actions)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        pres.id,
        consultation.id,
        pres.productId || null,
        pres.timeOfDay,
        pres.dosageInstructions,
        pres.applicationFrequency,
        pres.stepName || null,
        pres.customProductName || null,
        pres.customBrand || null,
        pres.customActiveIngredients || null,
        pres.customActions || null
      ]
    });
  }

  await executeAtomic(stmts);
}

// Guardado clínico: local atómico + remoto atómico. Si el remoto falla lanza el error (el guardado
// local ya quedó hecho y la sincronización lo reintenta al reconectar/iniciar).
export async function saveConsultationTransaction(
  consultation: Consultation,
  steps: ConsultationStep[],
  prescriptions: Prescription[]
): Promise<void> {
  const stamped: Consultation = { ...consultation, updatedAt: new Date().toISOString() };
  const finalSteps: ConsultationStep[] = [];
  const finalPrescriptions: Prescription[] = [];
  await db.transaction('rw', [db.consultations, db.consultation_steps, db.prescriptions], async () => {
    await db.consultations.put(stamped);
    await db.consultation_steps.where('consultationId').equals(stamped.id).delete();
    for (const step of steps) {
      // Un paso/prescripción con un id que ya pertenece a OTRA consulta (p. ej. un borrador restaurado
      // que se guarda como visita nueva) le ROBABA la fila a esa consulta y hacía fallar la subida
      // (clave duplicada). Se le asigna un id nuevo para conservar ambos.
      const existing = await db.consultation_steps.get(step.id);
      const safe = existing && existing.consultationId !== stamped.id ? { ...step, id: newId('STEP') } : step;
      finalSteps.push(safe);
      await db.consultation_steps.put(safe);
    }
    await db.prescriptions.where('consultationId').equals(stamped.id).delete();
    for (const pres of prescriptions) {
      const existing = await db.prescriptions.get(pres.id);
      const safe = existing && existing.consultationId !== stamped.id ? { ...pres, id: newId('PRES') } : pres;
      finalPrescriptions.push(safe);
      await db.prescriptions.put(safe);
    }
  });

  if (navigator.onLine) {
    await pushConsultationRemote(stamped, finalSteps, finalPrescriptions);
  }
}

// --- Papelera (borrado suave) ----------------------------------------------------------------
// Se estampa la fecha de edición para que la sincronización respete la decisión más reciente
// (antes un borrado/restauración hecho sin conexión era revertido por la copia vieja del servidor).

export async function setPatientDeleted(id: string, deleted: boolean): Promise<boolean> {
  const p = await db.patients.get(id);
  if (!p) return false;
  const now = new Date().toISOString();
  const { deletedAt: _old, ...rest } = p;
  const updated: Patient = deleted ? { ...rest, deletedAt: now, updatedAt: now } : { ...rest, updatedAt: now };
  await db.patients.put(updated);
  if (!navigator.onLine) return false;
  try {
    await executeQuery(`UPDATE ${getTableName('patients')} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [updated.deletedAt || null, now, id]);
    return true;
  } catch (e) {
    console.warn('Fallo temporal al actualizar la papelera de pacientes en Turso:', e);
    return false;
  }
}

export async function setConsultationDeleted(id: string, deleted: boolean): Promise<boolean> {
  const c = await db.consultations.get(id);
  if (!c) return false;
  const now = new Date().toISOString();
  const { deletedAt: _old, ...rest } = c;
  const updated: Consultation = deleted ? { ...rest, deletedAt: now, updatedAt: now } : { ...rest, updatedAt: now };
  await db.consultations.put(updated);
  if (!navigator.onLine) return false;
  try {
    await executeQuery(`UPDATE ${getTableName('consultations')} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [updated.deletedAt || null, now, id]);
    return true;
  } catch (e) {
    console.warn('Fallo temporal al actualizar la papelera de visitas en Turso:', e);
    return false;
  }
}

// --- Eliminación definitiva con "lápidas" ------------------------------------------------------
// Borrar una fila en un dispositivo no basta: otro dispositivo (o este mismo, sin conexión en ese
// momento) conserva su copia y, al sincronizar, la volvía a subir/descargar: el registro "resucitaba".
// Cada eliminación definitiva deja una lápida (tipo + id) en Turso; todos los dispositivos la aplican.

export type TombstoneKind = 'product' | 'patient' | 'consultation';
const TOMBSTONES_LS = 'dermatique_tombstones';

type LocalTombstones = Record<string, { at: string; pushed: boolean }>;
function loadTombstones(): LocalTombstones {
  try { return JSON.parse(localStorage.getItem(TOMBSTONES_LS) || '{}') || {}; } catch (e) { return {}; }
}
function saveTombstones(t: LocalTombstones) {
  try { localStorage.setItem(TOMBSTONES_LS, JSON.stringify(t)); } catch (e) { /* sin localStorage */ }
}

export function recordTombstone(kind: TombstoneKind, id: string) {
  const t = loadTombstones();
  t[`${kind}:${id}`] = { at: new Date().toISOString(), pushed: false };
  saveTombstones(t);
}

let tombstoneTableReady = false;
async function ensureTombstoneTable(): Promise<string> {
  const tbl = getTableName('tombstones');
  if (!tombstoneTableReady) {
    await executeQuery(`CREATE TABLE IF NOT EXISTS ${tbl} (kind TEXT NOT NULL, id TEXT NOT NULL, deleted_at TEXT NOT NULL, PRIMARY KEY (kind, id))`);
    tombstoneTableReady = true;
  }
  return tbl;
}

async function deleteConsultationRemote(id: string) {
  await executeAtomic([
    { sql: `DELETE FROM ${getTableName('prescriptions')} WHERE consultation_id = ?`, args: [id] },
    { sql: `DELETE FROM ${getTableName('consultation_steps')} WHERE consultation_id = ?`, args: [id] },
    { sql: `DELETE FROM ${getTableName('consultations')} WHERE id = ?`, args: [id] }
  ]);
}

async function applyRemoteDelete(kind: TombstoneKind, id: string) {
  if (kind === 'product') {
    await executeQuery(`DELETE FROM ${getTableName('products')} WHERE id = ?`, [id]);
  } else if (kind === 'consultation') {
    await deleteConsultationRemote(id);
  } else {
    const res = await executeQuery(`SELECT id FROM ${getTableName('consultations')} WHERE patient_id = ?`, [id]);
    for (const r of res.rows || []) await deleteConsultationRemote(String(r.id));
    await executeQuery(`DELETE FROM ${getTableName('anamnesis')} WHERE patient_id = ?`, [id]);
    await executeQuery(`DELETE FROM ${getTableName('patients')} WHERE id = ?`, [id]);
  }
}

async function applyLocalDelete(kind: TombstoneKind, id: string) {
  if (kind === 'product') {
    await db.products.delete(id);
  } else if (kind === 'consultation') {
    await db.prescriptions.where('consultationId').equals(id).delete();
    await db.consultation_steps.where('consultationId').equals(id).delete();
    await db.consultations.delete(id);
  } else {
    const cons = await db.consultations.where('patientId').equals(id).toArray();
    for (const c of cons) await applyLocalDelete('consultation', c.id);
    await db.anamnesis.where('patientId').equals(id).delete();
    await db.patients.delete(id);
  }
}

// Sube las eliminaciones pendientes de este dispositivo y aplica aquí las hechas en otros.
export async function syncTombstones(): Promise<void> {
  if (!navigator.onLine) return;
  const tbl = await ensureTombstoneTable();
  const local = loadTombstones();

  for (const [key, info] of Object.entries(local)) {
    if (info.pushed) continue;
    const sep = key.indexOf(':');
    const kind = key.slice(0, sep) as TombstoneKind;
    const id = key.slice(sep + 1);
    try {
      await applyRemoteDelete(kind, id);
      await executeQuery(`INSERT OR REPLACE INTO ${tbl} (kind, id, deleted_at) VALUES (?, ?, ?)`, [kind, id, info.at]);
      local[key] = { ...info, pushed: true };
    } catch (e) {
      console.warn('No se pudo subir una eliminación a Turso; se reintentará:', e);
    }
  }

  const remote = await executeQuery(`SELECT kind, id, deleted_at FROM ${tbl}`);
  for (const r of remote.rows || []) {
    const key = `${r.kind}:${r.id}`;
    if (local[key]?.pushed) continue;
    await applyLocalDelete(r.kind as TombstoneKind, String(r.id));
    local[key] = { at: String(r.deleted_at), pushed: true };
  }
  saveTombstones(local);
}

async function tableHasColumn(tableName: string, columnName: string): Promise<boolean> {
  try {
    const res = await executeQuery(`PRAGMA table_info(${tableName})`);
    return res.rows.some((r: any) => String(r.name).toLowerCase() === columnName.toLowerCase());
  } catch (e) {
    // Si no se puede inspeccionar el esquema, asumir que ya está migrado para evitar reconstrucciones destructivas.
    return true;
  }
}

// Evita que llamadas concurrentes (p. ej. React StrictMode invocando el mismo efecto dos veces)
// disparen dos migraciones destructivas en paralelo contra la misma tabla remota.
let seedTablesInFlight: Promise<void> | null = null;

export async function seedTables(): Promise<void> {
  if (!navigator.onLine) return;
  if (seedTablesInFlight) return seedTablesInFlight;
  seedTablesInFlight = seedTablesImpl();
  try {
    await seedTablesInFlight;
  } finally {
    seedTablesInFlight = null;
  }
}

async function seedTablesImpl(): Promise<void> {
  try {
    const tblPatients = getTableName('patients');
    const tblAnamnesis = getTableName('anamnesis');
    const tblProducts = getTableName('products');
    const tblConsultations = getTableName('consultations');
    const tblSteps = getTableName('consultation_steps');
    const tblPrescriptions = getTableName('prescriptions');
    const tblProductTypes = getTableName('product_types');

    // 1. Setup tables (Isolated per License Key or Master) — un solo request en lote en vez de
    // 6 idas y vueltas de red secuenciales, para que la app no se quede colgada en "Sincronizando...".
    await executeBatch([
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblPatients} (
          id TEXT PRIMARY KEY,
          first_name_encrypted TEXT NOT NULL,
          last_name_encrypted TEXT NOT NULL,
          date_of_birth TEXT NOT NULL,
          email_hashed TEXT UNIQUE NOT NULL,
          phone_encrypted TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblAnamnesis} (
          id TEXT PRIMARY KEY,
          patient_id TEXT NOT NULL UNIQUE,
          medical_diagnosis TEXT,
          surgical_history TEXT,
          allergies_cosmetics TEXT NOT NULL DEFAULT '',
          current_medications TEXT NOT NULL DEFAULT '',
          lifestyle_metrics TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblProducts} (
          id TEXT PRIMARY KEY,
          sku TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          brand_line TEXT NOT NULL,
          active_ingredients TEXT NOT NULL DEFAULT '',
          physiological_actions TEXT NOT NULL DEFAULT '',
          retail_price REAL NOT NULL,
          is_professional_use INTEGER DEFAULT 1 CHECK (is_professional_use IN (0, 1, 2)),
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblConsultations} (
          id TEXT PRIMARY KEY,
          patient_id TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          visit_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          skin_biotype TEXT NOT NULL,
          fitzpatrick_scale INTEGER CHECK (fitzpatrick_scale BETWEEN 1 AND 6),
          skin_conditions TEXT NOT NULL DEFAULT '',
          medical_diagnosis TEXT,
          clinical_notes TEXT NOT NULL,
          state TEXT NOT NULL DEFAULT 'Borrador' CHECK (state IN ('Borrador', 'Admision', 'Consentimiento', 'Tratamiento', 'Evaluacion')),
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
          recommendations TEXT
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblSteps} (
          id TEXT PRIMARY KEY,
          consultation_id TEXT NOT NULL,
          step_order INTEGER NOT NULL,
          step_name TEXT NOT NULL,
          product_id TEXT,
          custom_product_name TEXT,
          custom_brand TEXT,
          custom_active_ingredients TEXT,
          custom_actions TEXT,
          application_description TEXT,
          aparatology_settings TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (consultation_id, step_order)
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblPrescriptions} (
          id TEXT PRIMARY KEY,
          consultation_id TEXT NOT NULL,
          product_id TEXT,
          time_of_day TEXT NOT NULL CHECK (time_of_day IN ('Dia', 'Noche', 'Dia y Noche')),
          dosage_instructions TEXT NOT NULL,
          application_frequency TEXT NOT NULL,
          step_name TEXT,
          custom_product_name TEXT,
          custom_brand TEXT,
          custom_active_ingredients TEXT,
          custom_actions TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      ` },
      { sql: `
        CREATE TABLE IF NOT EXISTS ${tblProductTypes} (
          name TEXT PRIMARY KEY,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      ` }
    ]);
    // Hot migration (una sola vez): agrega skin_biotypes reconstruyendo la tabla solo si aún no existe la columna.
    // IMPORTANTE: esta reconstrucción es destructiva (DROP + RENAME), por eso se protege con la
    // verificación de esquema de abajo para que nunca vuelva a ejecutarse una vez migrada la tabla.
    if (!(await tableHasColumn(tblProducts, 'skin_biotypes'))) {
      try {
        await executeQuery(`PRAGMA foreign_keys = OFF`);
        await executeQuery(`
          CREATE TABLE IF NOT EXISTS ${tblProducts}_new (
            id TEXT PRIMARY KEY,
            sku TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            brand_line TEXT NOT NULL,
            active_ingredients TEXT NOT NULL DEFAULT '',
            physiological_actions TEXT NOT NULL DEFAULT '',
            retail_price REAL NOT NULL,
            is_professional_use INTEGER DEFAULT 1 CHECK (is_professional_use IN (0, 1, 2)),
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            skin_biotypes TEXT DEFAULT '[]'
          )
        `);
        await executeQuery(`
          INSERT OR IGNORE INTO ${tblProducts}_new (id, sku, name, brand_line, active_ingredients, physiological_actions, retail_price, is_professional_use, created_at, skin_biotypes)
          SELECT id, sku, name, brand_line, active_ingredients, physiological_actions, retail_price, is_professional_use, created_at, '[]' FROM ${tblProducts}
        `);
        await executeQuery(`DROP TABLE IF EXISTS ${tblProducts}`);
        await executeQuery(`ALTER TABLE ${tblProducts}_new RENAME TO ${tblProducts}`);
        await executeQuery(`PRAGMA foreign_keys = ON`);
        console.log("Hot migration of products table completed successfully with foreign keys bypassed.");
      } catch(err) {
        console.warn("Hot migration of products table warning/skipped:", err);
        try {
          await executeQuery(`PRAGMA foreign_keys = ON`);
        } catch(e) {}
      }
    }

    // Hot migration (una sola vez): relaja product_id a NULL y agrega columnas nuevas, reconstruyendo
    // la tabla solo si el esquema todavía no está migrado. Misma protección que arriba: sin esta
    // verificación, esta reconstrucción destructiva se repetiría en cada carga de la app.
    if (!(await tableHasColumn(tblPrescriptions, 'custom_active_ingredients'))) {
      try {
        await executeQuery(`PRAGMA foreign_keys = OFF`);
        await executeQuery(`
          CREATE TABLE IF NOT EXISTS ${tblPrescriptions}_new (
            id TEXT PRIMARY KEY,
            consultation_id TEXT NOT NULL,
            product_id TEXT,
            time_of_day TEXT NOT NULL CHECK (time_of_day IN ('Dia', 'Noche', 'Dia y Noche')),
            dosage_instructions TEXT NOT NULL,
            application_frequency TEXT NOT NULL,
            step_name TEXT,
            custom_product_name TEXT,
            custom_brand TEXT,
            custom_active_ingredients TEXT,
            custom_actions TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (consultation_id) REFERENCES ${tblConsultations}(id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES ${tblProducts}(id) ON DELETE SET NULL
          )
        `);
        // We will perform table schema check/migration by selecting whatever exists and mapping it
        // Let's check which columns are in the old table and insert them or fallback to NULL
        try {
          await executeQuery(`
            INSERT OR IGNORE INTO ${tblPrescriptions}_new (id, consultation_id, product_id, time_of_day, dosage_instructions, application_frequency)
            SELECT id, consultation_id, product_id, time_of_day, dosage_instructions, application_frequency FROM ${tblPrescriptions}
          `);
        } catch(insErr) {
          // Old columns might differ or we already have the new columns. Let's do a complete copy of existing fields
          try {
            await executeQuery(`
              INSERT OR IGNORE INTO ${tblPrescriptions}_new (id, consultation_id, product_id, time_of_day, dosage_instructions, application_frequency, step_name, custom_product_name, custom_brand, custom_active_ingredients, custom_actions)
              SELECT id, consultation_id, product_id, time_of_day, dosage_instructions, application_frequency, step_name, custom_product_name, custom_brand, custom_active_ingredients, custom_actions FROM ${tblPrescriptions}
            `);
          } catch(insErr2) {}
        }
        await executeQuery(`DROP TABLE IF EXISTS ${tblPrescriptions}`);
        await executeQuery(`ALTER TABLE ${tblPrescriptions}_new RENAME TO ${tblPrescriptions}`);
        await executeQuery(`PRAGMA foreign_keys = ON`);
        console.log("Hot migration of prescriptions table completed successfully.");
      } catch(err) {
        console.warn("Hot migration of prescriptions table warning/skipped:", err);
        try {
          await executeQuery(`PRAGMA foreign_keys = ON`);
        } catch(e) {}
      }
    }

    // Add new columns to existing tables if missing. En un solo lote: cada ALTER que falle porque
    // la columna ya existe no interrumpe a los demás (Turso ejecuta cada statement del pipeline de
    // forma independiente), así que es seguro ignorar el error del lote completo.
    try {
      await executeBatch([
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN allergies TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN medical_conditions TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN recommendations TEXT` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN skin_biotypes TEXT DEFAULT '[]'` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN product_type TEXT DEFAULT 'General'` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN stock_quantity INTEGER DEFAULT 10` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN cost_price REAL DEFAULT 0` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN reorder_point INTEGER DEFAULT 3` },
        { sql: `ALTER TABLE ${tblProducts} ADD COLUMN updated_at TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN before_image_url TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN after_image_url TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN consent_accepted INTEGER DEFAULT 0` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN signature_data TEXT` },
        { sql: `ALTER TABLE ${tblConsultations} ADD COLUMN deleted_at TEXT` },
        { sql: `ALTER TABLE ${tblPatients} ADD COLUMN deleted_at TEXT` },
        { sql: `ALTER TABLE ${tblPatients} ADD COLUMN folio TEXT` },
        // Ensure all custom step columns exist
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN custom_product_name TEXT` },
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN custom_brand TEXT` },
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN custom_active_ingredients TEXT` },
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN custom_actions TEXT` },
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN application_description TEXT` },
        { sql: `ALTER TABLE ${tblSteps} ADD COLUMN aparatology_settings TEXT` }
      ]);
    } catch (e) {}

    // Create default users table if missing
    await executeQuery(`
      CREATE TABLE IF NOT EXISTS usuarios (
        usuario TEXT PRIMARY KEY,
        contrasena TEXT NOT NULL,
        rol TEXT DEFAULT 'especialista'
      )
    `);

    await executeQuery(`
      INSERT OR REPLACE INTO usuarios (usuario, contrasena, rol)
      VALUES ('clinica_dermatique', 'Dermatique2026', 'especialista')
    `);

    // Seed default products
    const defaultProducts = [
      ['MIG-ARM01', 'SKU-MIG-ARM01', 'Ambar', 'Miguett', '["Vetiveria zizanioides", "Santalum album", "Rosmarinus officinalis"]', '["Antioxidante", "calmante", "antiinflamatorio"]', 450.00, 1],
      ['CAS-ARM01', 'SKU-CAS-ARM01', 'Harmonizing Balance Cream', 'Casmara', '["Extracto de Flor de Loto", "Goji Berries", "Alantoína"]', '["Equilibrante", "calmante", "antioxidante"]', 980.00, 1],
      ['GDC-ARM02', 'SKU-GDC-ARM02', 'Royal Jelly Comforting Harmonizing Emulsion', 'Germaine de Capuccini', '["Jalea Real", "Extracto de Poria Cocos", "Pantenol"]', '["Nutritiva", "armonizadora", "revitalizante"]', 1160.00, 1],
      ['MES-ARM03', 'SKU-MES-ARM03', 'Balancing & Harmonizing Skin Repair', 'Mesoestetic', '["Centella Asiática", "Extracto de Caléndula", "Alfa-bisabolol"]', '["Reparador", "desensibilizante"]', 1300.00, 1],
      ['SKE-ARM04', 'SKU-SKE-ARM04', 'Aquatherm Harmonizing Cream F1', 'Skeyndor', '["Agua Termal", "Prebióticos azucarados", "Ceramidas"]', '["Calmante", "restaurador de barrera"]', 1040.00, 1],
      ['LID-ARM05', 'SKU-LID-ARM05', 'Sense Control Harmonizing Treatment', 'Lidherma', '["Péptidos desensibilizantes", "Aloe Vera", "Extracto de Avena"]', '["Disminuye la rojez", "descongestiona"]', 620.00, 0]
    ];

    await executeBatch(defaultProducts.map(prod => ({
      sql: `INSERT OR IGNORE INTO ${tblProducts} (id, sku, name, brand_line, active_ingredients, physiological_actions, retail_price, is_professional_use)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: prod
    })));

    // Migrate legacy productos_activos to products if the table exists and contains records
    try {
      const existing = await executeQuery("SELECT * FROM productos_activos");
      if (existing && existing.rows && existing.rows.length > 0) {
        const grouped: Record<string, {
          name: string;
          brand: string;
          actives: string[];
          actions: string[];
          protocol: string;
        }> = {};

        for (const row of existing.rows) {
          const key = `${row.linea}_${row.producto}`.toLowerCase();
          if (!grouped[key]) {
            grouped[key] = {
              name: row.producto,
              brand: row.linea,
              actives: [],
              actions: [],
              protocol: row.protocolo || ''
            };
          }
          if (row.activo && !grouped[key].actives.includes(row.activo)) {
            grouped[key].actives.push(row.activo);
          }
          if (row.accion && !grouped[key].actions.includes(row.accion)) {
            grouped[key].actions.push(row.accion);
          }
        }

        // Traer de una sola vez todos los pares nombre+marca ya existentes, en vez de hacer un SELECT
        // por cada grupo (podían ser decenas de idas y vueltas de red en cada carga de la app).
        const existingNames = await executeQuery("SELECT name, brand_line FROM products");
        const existingKeys = new Set(
          (existingNames.rows || []).map((r: any) => `${String(r.name).toLowerCase()}_${String(r.brand_line).toLowerCase()}`)
        );

        let idx = 10; // offset so default ids don't collide
        const insertStmts: { sql: string; args: any[] }[] = [];
        for (const key of Object.keys(grouped)) {
          const item = grouped[key];
          const lookupKey = `${item.name.toLowerCase()}_${(item.brand || 'General').toLowerCase()}`;
          if (existingKeys.has(lookupKey)) {
            continue;
          }

          const id = `MIG-${idx.toString().padStart(4, '0')}`;
          const brandCode = item.brand ? item.brand.substring(0, 3).toUpperCase() : 'GEN';
          const sku = `SKU-${brandCode}-${idx.toString().padStart(4, '0')}`;
          const activeJSON = JSON.stringify(item.actives);
          const actionJSON = JSON.stringify(item.actions);
          const isProfessional = item.protocol === 'Apoyo en Casa' ? 0 : 1;

          insertStmts.push({
            sql: `INSERT OR IGNORE INTO products (id, sku, name, brand_line, active_ingredients, physiological_actions, retail_price, is_professional_use)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [id, sku, item.name, item.brand || 'General', activeJSON, actionJSON, 500.00, isProfessional]
          });
          idx++;
        }
        if (insertStmts.length > 0) {
          await executeBatch(insertStmts);
        }
      }
    } catch (migErr) {
      console.warn("Skip legacy productos_activos migration:", migErr);
    }
  } catch(e) {
    console.error("Database seeding failed:", e);
  }
}

// Automatic recovery of legacy user products and data from previous IndexedDB databases
//
// Es una migración de UNA sola vez y NUNCA pisa datos actuales. Antes corría en cada arranque y
// hacía `put` incondicional: cualquier base legada que siguiera en el navegador volvía a meter sus
// productos viejos encima de los actuales (mismo id) en cada apertura, revirtiendo ediciones.
const LEGACY_RESTORE_FLAG = 'dermatique_legacy_restore_done_v1';

export async function restoreLegacyIndexedDBData(): Promise<void> {
  try {
    if (localStorage.getItem(LEGACY_RESTORE_FLAG)) return;
  } catch (e) {}

  const legacyDBNames = [
    'DermatiqueClinicalDB_v6',
    'DermatiqueClinicalDB_v5',
    'DermatiqueClinicalDB_v4',
    'DermatiqueClinicalDB_v3',
    'DermatiqueClinicalDB_v2',
    'DermatiqueClinicalDB',
    'ClinicalDB',
    'DermatiqueDB'
  ];

  for (const dbName of legacyDBNames) {
    try {
      const exists = await Dexie.exists(dbName);
      if (exists) {
        const oldDb = new Dexie(dbName);
        await oldDb.open();
        
        // Recover products
        if (oldDb.tables.some(t => t.name === 'products')) {
          const oldProducts = await oldDb.table('products').toArray();
          for (const prod of oldProducts) {
            if (await db.products.get(prod.id)) continue; // nunca pisar un producto actual
            await db.products.put(prod);
            if (navigator.onLine) {
              try {
                await executeQuery(
                  `INSERT OR IGNORE INTO products (id, sku, name, brand_line, active_ingredients, physiological_actions, retail_price, is_professional_use, skin_biotypes)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                  [prod.id, prod.sku, prod.name, prod.brandLine, prod.activeIngredients, prod.physiologicalActions, prod.retailPrice, typeof prod.isProfessionalUse === 'boolean' ? (prod.isProfessionalUse ? 1 : 0) : Number(prod.isProfessionalUse), prod.skinBiotypes || '[]']
                );
              } catch(e) {}
            }
          }
        }
        
        // Recover patients
        if (oldDb.tables.some(t => t.name === 'patients')) {
          const oldPatients = await oldDb.table('patients').toArray();
          for (const pat of oldPatients) {
            if (await db.patients.get(pat.id)) continue;
            await db.patients.put(pat);
          }
        }
        oldDb.close();
      }
    } catch(e) {
      console.warn(`Attempt to restore from legacy DB ${dbName} skipped:`, e);
    }
  }
  try {
    localStorage.setItem(LEGACY_RESTORE_FLAG, String(Date.now()));
  } catch (e) {}
}

// --- Puente de fotos celular -> PC ---
// Tabla efímera y SIN prefijo de licencia (a propósito): el celular que escanea el QR nunca inició
// sesión en la app (no tiene el token de licencia en su localStorage), así que no puede resolver el
// nombre de tabla multi-tenant. Un token aleatorio (UUID) por transferencia es suficiente aislamiento
// para un relevo de un solo uso que se borra apenas se recoge (o solo, tras una hora).
const PHOTO_TRANSFER_TABLE = 'photo_transfers';

export async function ensurePhotoTransferTable(): Promise<void> {
  try {
    await executeQuery(`
      CREATE TABLE IF NOT EXISTS ${PHOTO_TRANSFER_TABLE} (
        token TEXT PRIMARY KEY,
        image_data TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `);
  } catch (e) {
    console.warn('No se pudo asegurar la tabla de puente de fotos:', e);
  }
}

export async function submitPhotoTransfer(token: string, imageDataUrl: string): Promise<void> {
  await ensurePhotoTransferTable();
  await executeQuery(
    `INSERT INTO ${PHOTO_TRANSFER_TABLE} (token, image_data, created_at) VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(token) DO UPDATE SET image_data = excluded.image_data, created_at = CURRENT_TIMESTAMP`,
    [token, imageDataUrl]
  );
}

export async function fetchPhotoTransfer(token: string): Promise<string | null> {
  try {
    const res = await executeQuery(`SELECT image_data FROM ${PHOTO_TRANSFER_TABLE} WHERE token = ?`, [token]);
    if (!res.rows.length) return null;
    return (res.rows[0] as any).image_data || null;
  } catch (e) {
    // La tabla no existe hasta que el celular envía la primera foto (submitPhotoTransfer la crea);
    // mientras tanto cada sondeo desde la PC fallaría con "no such table" — es un estado normal de
    // espera, no un error real, así que se trata igual que "todavía no ha llegado nada".
    return null;
  }
}

export async function deletePhotoTransfer(token: string): Promise<void> {
  try {
    await executeQuery(`DELETE FROM ${PHOTO_TRANSFER_TABLE} WHERE token = ?`, [token]);
  } catch (e) {
    // Silencioso: la limpieza es best-effort, no debe romper el flujo de recepción de la foto.
  }
}

// Purga transferencias huérfanas (el especialista canceló o nunca volvió a la PC) para que la tabla
// no crezca indefinidamente con fotos sin reclamar.
export async function cleanupOldPhotoTransfers(): Promise<void> {
  try {
    await executeQuery(`DELETE FROM ${PHOTO_TRANSFER_TABLE} WHERE created_at < datetime('now', '-2 hours')`);
  } catch (e) {
    // Ignorar: la tabla podría no existir todavía si nadie ha usado el puente de fotos.
  }
}

// Construye el mismo JSON de respaldo completo que usa el Centro de Respaldo manual (BackupModal),
// centralizado aquí para que también lo use el respaldo automático programado sin duplicar la lista
// de tablas en dos lugares que se puedan desincronizar.
export async function buildBackupJSON(): Promise<string> {
  const products = await db.products.toArray();
  const patients = await db.patients.toArray();
  const anamnesis = await db.anamnesis.toArray();
  const consultations = await db.consultations.toArray();
  const consultation_steps = await db.consultation_steps.toArray();
  const prescriptions = await db.prescriptions.toArray();

  const backupData = {
    exportDate: new Date().toISOString(),
    version: '7.0',
    data: { products, patients, anamnesis, consultations, consultation_steps, prescriptions }
  };
  return JSON.stringify(backupData, null, 2);
}

// Dispara la descarga del archivo de respaldo (mismo mecanismo que el botón "Exportar" manual: un
// <a download> programático, que la mayoría de navegadores guarda directo en Descargas sin diálogo).
export async function downloadBackupFile(filenamePrefix: string = 'Respaldo_Dermatique'): Promise<void> {
  const jsonStr = await buildBackupJSON();
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

