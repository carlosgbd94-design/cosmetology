// Cuentas con prueba gratuita: cliente del Worker de licencias.
// El estado de acceso (prueba / activa / solo lectura / bloqueada) lo calcula el SERVIDOR; aquí solo
// se guarda la última respuesta para poder mostrar avisos y bloquear escrituras sin conexión.

export const LICENSE_API: string =
  ((import.meta as any).env?.VITE_LICENSE_API as string | undefined) || 'https://dermatique-license-worker.carlosgbd94.workers.dev';

const ACCOUNT_LS = 'dermatique_account';

// Cuentas por correo que usan la marca Xarixuri y los datos originales (tablas de la clave maestra).
const XARIXURI_EMAILS = ['farias.mx95@gmail.com'];
export function isXarixuriEmail(): boolean {
  try {
    const email = String(JSON.parse(localStorage.getItem(ACCOUNT_LS) || 'null')?.email || '').trim().toLowerCase();
    return !!email && XARIXURI_EMAILS.includes(email);
  } catch (e) { return false; }
}

export interface AccountInfo {
  email: string;
  plan: 'esencial' | 'pro' | 'clinica';
  status: 'trial' | 'active' | 'read_only' | 'locked';
  trialEndsAt: string | null;
  paidUntil: string | null;
  daysLeft: number;
  readOnly: boolean;
  locked: boolean;
  maxDevices: number;
  hasBilling?: boolean;
  canceled?: boolean;
}

type Listener = () => void;
const listeners = new Set<Listener>();
export const subscribeAccount = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function getStoredAccount(): AccountInfo | null {
  try { return JSON.parse(localStorage.getItem(ACCOUNT_LS) || 'null'); } catch (e) { return null; }
}

export function storeAccount(a: AccountInfo | null | undefined) {
  if (a) localStorage.setItem(ACCOUNT_LS, JSON.stringify(a)); else localStorage.removeItem(ACCOUNT_LS);
  listeners.forEach(f => f());
}

// Modo solo lectura: se recalcula con la fecha local para que también funcione sin conexión
// (el servidor es la fuente de verdad en cuanto hay red; aquí solo se evita seguir escribiendo
// sin conexión cuando la prueba ya venció).
export function isReadOnly(): boolean {
  const a = getStoredAccount();
  if (!a) return false;
  if (isXarixuriEmail()) return false; // cuenta propietaria: sin límite de prueba ni plan
  if (a.status === 'read_only' || a.status === 'locked') return true;
  if (a.status === 'trial' && a.trialEndsAt && Date.now() > new Date(a.trialEndsAt).getTime()) return true;
  if (a.status === 'active' && a.paidUntil && Date.now() > new Date(a.paidUntil).getTime()) return true;
  return false;
}

export function daysLeftLocal(a: AccountInfo): number {
  const end = a.status === 'active' ? a.paidUntil : a.trialEndsAt;
  if (!end) return 0;
  return Math.max(0, Math.ceil((new Date(end).getTime() - Date.now()) / 86400000));
}

export class ReadOnlyError extends Error {
  constructor() { super('Tu prueba terminó: la cuenta está en modo solo lectura.'); this.name = 'ReadOnlyError'; }
}

let notifier: ((msg: string) => void) | null = null;
let lastNotice = 0;
export const setReadOnlyNotifier = (fn: ((msg: string) => void) | null) => { notifier = fn; };

// Escrituras de sistema (sembrado y sincronización): descargan datos del servidor aunque la cuenta
// esté en solo lectura. Las ediciones del usuario siguen bloqueadas.
let systemWrites = 0;
export async function withSystemWrites<T>(fn: () => Promise<T>): Promise<T> {
  systemWrites++;
  try { return await fn(); } finally { systemWrites--; }
}

/** Llamar antes de cualquier escritura. Lanza ReadOnlyError (y avisa una vez cada pocos segundos). */
export function assertWritable() {
  if (systemWrites > 0 || !isReadOnly()) return;
  if (notifier && Date.now() - lastNotice > 4000) {
    lastNotice = Date.now();
    notifier('Modo solo lectura: tu prueba terminó. Activa un plan para volver a editar.');
  }
  throw new ReadOnlyError();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${LICENSE_API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return (await r.json()) as T;
}

export const requestLoginCode = (email: string) =>
  post<{ ok: boolean; error?: string; devCode?: string }>('/account/request-code', { email });

export interface VerifyResult {
  ok: boolean; error?: string; isNew?: boolean; trialDenied?: boolean;
  licenseKey?: string; account?: AccountInfo; devices?: { used: number; max: number };
}
export const verifyLoginCode = (email: string, code: string, deviceId: string) =>
  post<VerifyResult>('/account/verify', { email, code, deviceId });

const returnUrl = () => `${window.location.origin}${(import.meta as any).env?.BASE_URL || '/'}`;

/** Crea la sesión de pago de Stripe y devuelve su URL (el precio lo calcula el servidor). */
export const startCheckout = (licenseKey: string, plan: string, months: number) =>
  post<{ ok: boolean; url?: string; error?: string }>('/billing/checkout', { licenseKey, plan, months, returnUrl: returnUrl() });

/** Portal de Stripe: cambiar tarjeta, cancelar, recibos. */
export const openBillingPortal = (licenseKey: string) =>
  post<{ ok: boolean; url?: string; error?: string }>('/billing/portal', { licenseKey, returnUrl: returnUrl() });

/** Vuelve a pedir el estado de la cuenta al servidor y lo guarda. */
export async function refreshAccount(licenseKey: string, deviceId: string): Promise<AccountInfo | null> {
  const r = await post<{ valid?: boolean; account?: AccountInfo }>('/validate', { licenseKey, deviceId });
  if (r.account) storeAccount(r.account);
  return r.account || null;
}
