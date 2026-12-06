import { sha256 } from './crypto';
import { markSettingChanged } from './syncedSettings';

// Asistentes con permisos por módulo. IMPORTANTE (límite real): esto restringe lo que se ve y se puede usar en
// la pantalla de ESTE dispositivo (p. ej. la tablet de cabina); no es seguridad de servidor. Los datos siguen
// en el navegador/base de la licencia, así que sirve para evitar errores y accesos casuales, no para impedir a
// alguien técnico leer la información. Los PIN se guardan con hash (SHA-256 + sal), nunca en texto.

export type AppModule = 'dashboard' | 'generator' | 'agenda' | 'finanzas' | 'atlas' | 'inventory' | 'records';
export const MODULE_LABEL: Record<AppModule, string> = {
  dashboard: 'Tablero', generator: 'Generador de Fichas', agenda: 'Agenda', finanzas: 'Pagos', atlas: 'Atlas', inventory: 'Catálogo', records: 'Expedientes'
};
export const ALL_MODULES = Object.keys(MODULE_LABEL) as AppModule[];

export interface Assistant { id: string; name: string; pinHash: string; modules: AppModule[]; canSeeMoney: boolean }

const LS_ASSISTANTS = 'dermatique_assistants';
const LS_OWNER = 'dermatique_owner_pin';
const LS_ACTIVE = 'dermatique_active_assistant'; // por dispositivo (no se sincroniza)
const SALT = 'dermatique-pin-v1';

export const hashPin = (pin: string) => sha256(`${SALT}:${pin}`);

export function readAssistants(): Assistant[] {
  try { const v = JSON.parse(localStorage.getItem(LS_ASSISTANTS) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
export function saveAssistants(list: Assistant[]) {
  try { localStorage.setItem(LS_ASSISTANTS, JSON.stringify(list)); } catch (e) { /* sin storage */ }
  markSettingChanged('assistants');
}
export const hasOwnerPin = () => !!localStorage.getItem(LS_OWNER);
export async function setOwnerPin(pin: string) {
  try { localStorage.setItem(LS_OWNER, await hashPin(pin)); } catch (e) { /* sin storage */ }
  markSettingChanged('owner_pin');
}
export async function checkOwnerPin(pin: string) { return (await hashPin(pin)) === localStorage.getItem(LS_OWNER); }
export const getActiveAssistantId = () => localStorage.getItem(LS_ACTIVE) || '';
export function setActiveAssistantId(id: string) { try { if (id) localStorage.setItem(LS_ACTIVE, id); else localStorage.removeItem(LS_ACTIVE); } catch (e) { /* sin storage */ } }
