import { MASTER_LICENSE_KEY } from './db';
import { getStoredAccount } from './account';

// Marca visible según la cuenta: la clave maestra (la clínica original) conserva su propio logo y nombre;
// cualquier otra cuenta ve el logo general de Skinara. El logo que cada clínica sube en este dispositivo
// ('dermatique_clinic_logo') tiene prioridad en los PDF.
const XARIXURI_LOGO = 'https://raw.githubusercontent.com/carlosgbd94-design/Logos/refs/heads/main/logo_xarixuri_cosmetolog_a-removebg-preview.png';

// Cuentas por correo que también usan la marca Xarixuri.
const XARIXURI_EMAILS = ['xari.fm95@gmail.com'];

export function isMasterAccount(): boolean {
  const email = (getStoredAccount()?.email || '').trim().toLowerCase();
  if (email && XARIXURI_EMAILS.includes(email)) return true;
  const tk = (localStorage.getItem('dermatique_license_token') || '').trim().toUpperCase();
  return !!MASTER_LICENSE_KEY && tk === MASTER_LICENSE_KEY;
}

export function getBrand(): { name: string; logo: string; isMaster: boolean } {
  if (isMasterAccount()) return { name: 'Xarixuri Cosmetología', logo: XARIXURI_LOGO, isMaster: true };
  const base = (import.meta as any).env?.BASE_URL || '/';
  return { name: 'Skinara', logo: `${window.location.origin}${base}skinara-logo.png`, isMaster: false };
}
