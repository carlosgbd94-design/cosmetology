import { markSettingChanged } from './syncedSettings';

// Modelo y almacenamiento de agenda, servicios, disponibilidad, pagos y paquetes. Viven en localStorage y se
// sincronizan con Turso por el mismo mecanismo que las rutinas (ver syncedSettings.ts).

export type ApptStatus = 'pendiente' | 'confirmada' | 'completada' | 'cancelada' | 'no_asistio';

export interface Service { id: string; name: string; durationMin: number; price: number }
export interface DayHours { open: string; close: string } // 'HH:mm'
export interface Availability {
  slotMinutes: number;
  minNoticeHours: number;
  days: Record<string, DayHours | null>; // 0 = domingo ... 6 = sábado
}
export interface Appointment {
  id: string;
  patientId?: string;
  clientName: string;
  phone?: string;
  email?: string;
  serviceId?: string;
  serviceName: string;
  start: string; // 'YYYY-MM-DDTHH:mm' hora local de la clínica
  end: string;
  status: ApptStatus;
  notes?: string;
  source: 'manual' | 'online';
  slotResponseId?: string; // horario ocupado publicado para la página de reservas
  reminderSentAt?: string;
  createdAt: string;
  updatedAt: string;
}
export interface Payment {
  id: string; clientName: string; patientId?: string; concept: string; amount: number;
  method: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro'; date: string; appointmentId?: string; packageId?: string;
}
export interface SessionPackage {
  id: string; clientName: string; patientId?: string; name: string; sessionsTotal: number; sessionsUsed: number;
  price: number; createdAt: string;
}

export const LS = {
  appointments: 'dermatique_appointments',
  services: 'dermatique_services',
  availability: 'dermatique_availability',
  payments: 'dermatique_payments',
  packages: 'dermatique_packages',
  bookingToken: 'dermatique_booking_token',
  clinicProfile: 'dermatique_clinic_profile'
};

export const DEFAULT_AVAILABILITY: Availability = {
  slotMinutes: 30,
  minNoticeHours: 12,
  days: {
    '0': null,
    '1': { open: '09:00', close: '18:00' }, '2': { open: '09:00', close: '18:00' }, '3': { open: '09:00', close: '18:00' },
    '4': { open: '09:00', close: '18:00' }, '5': { open: '09:00', close: '18:00' }, '6': { open: '09:00', close: '14:00' }
  }
};

export const DEFAULT_SERVICES: Service[] = [
  { id: 'svc-limpieza', name: 'Limpieza facial profunda', durationMin: 60, price: 600 },
  { id: 'svc-valoracion', name: 'Valoración de piel', durationMin: 30, price: 300 }
];

export function readList<T>(key: string, fallback: T[] = []): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v : fallback; } catch (e) { return fallback; }
}
export function readAvailability(): Availability {
  try { const v = JSON.parse(localStorage.getItem(LS.availability) || 'null'); return v && v.days ? v : DEFAULT_AVAILABILITY; } catch (e) { return DEFAULT_AVAILABILITY; }
}
export function saveList(key: string, syncKey: string, list: unknown) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* sin espacio */ }
  markSettingChanged(syncKey);
}

export const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- Fechas (siempre hora local de la clínica, sin zona horaria) ----
export const pad = (n: number) => String(n).padStart(2, '0');
export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toLocalIso = (d: Date) => `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseLocal = (s: string) => { const [d, t] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [h, mi] = (t || '00:00').split(':').map(Number); return new Date(y, m - 1, dd, h, mi); };
export const addMinutes = (iso: string, min: number) => toLocalIso(new Date(parseLocal(iso).getTime() + min * 60000));
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export interface BusySlot { start: string; end: string }

// Horarios libres para un día y un servicio, según disponibilidad y lo ya ocupado.
export function computeSlots(dateKey: string, durationMin: number, av: Availability, busy: BusySlot[], now = new Date()): string[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const hours = av.days[String(day.getDay())];
  if (!hours) return [];
  const out: string[] = [];
  const limit = now.getTime() + av.minNoticeHours * 3600000;
  const busyRanges = busy.map(b => [parseLocal(b.start).getTime(), parseLocal(b.end).getTime()]);
  for (let t = toMin(hours.open); t + durationMin <= toMin(hours.close); t += av.slotMinutes) {
    const s = new Date(y, m - 1, d, Math.floor(t / 60), t % 60);
    const e = s.getTime() + durationMin * 60000;
    if (s.getTime() < limit) continue;
    if (busyRanges.some(([bs, be]) => s.getTime() < be && e > bs)) continue;
    out.push(toLocalIso(s));
  }
  return out;
}

export const STATUS_LABEL: Record<ApptStatus, string> = {
  pendiente: 'Pendiente', confirmada: 'Confirmada', completada: 'Completada', cancelada: 'Cancelada', no_asistio: 'No asistió'
};
export const ACTIVE_STATUSES: ApptStatus[] = ['pendiente', 'confirmada'];
export const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n || 0);
