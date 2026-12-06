import { assertWritable } from './account';
import { markSettingChanged } from './syncedSettings';

// Modelo y almacenamiento de agenda, servicios, disponibilidad, pagos y paquetes. Viven en localStorage y se
// sincronizan con Turso por el mismo mecanismo que las rutinas (ver syncedSettings.ts).

export type ApptStatus = 'pendiente' | 'confirmada' | 'completada' | 'cancelada' | 'no_asistio';

export interface Service { id: string; name: string; durationMin: number; price: number; category?: string; description?: string }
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
  { id: 'svc-limpieza', name: 'Limpieza facial profunda', durationMin: 60, price: 600, category: 'Faciales', description: 'Higiene profunda, extracción y mascarilla según tu tipo de piel.' },
  { id: 'svc-valoracion', name: 'Valoración de piel', durationMin: 30, price: 300, category: 'Valoración', description: 'Análisis de tu piel y plan de tratamiento y rutina en casa.' }
];

/** Menú sugerido de cabina: se carga con un botón en Servicios y horarios. Precio 0 = "a consultar" hasta que se capture el real. */
export const SERVICE_CATALOG: Service[] = [
  { id: 'cat-valoracion', name: 'Valoración de piel', durationMin: 30, price: 0, category: 'Valoración', description: 'Análisis de tu piel, historial y plan de tratamiento personalizado.' },
  { id: 'cat-limpieza', name: 'Limpieza facial profunda', durationMin: 60, price: 0, category: 'Faciales', description: 'Higiene profunda, extracción y mascarilla según tu tipo de piel.' },
  { id: 'cat-hidratante', name: 'Facial hidratante', durationMin: 60, price: 0, category: 'Faciales', description: 'Hidratación intensiva para piel seca, opaca o deshidratada.' },
  { id: 'cat-antiacne', name: 'Facial antiacné', durationMin: 75, price: 0, category: 'Faciales', description: 'Control de grasa e imperfecciones con activos purificantes.' },
  { id: 'cat-antiedad', name: 'Facial antiedad', durationMin: 75, price: 0, category: 'Faciales', description: 'Activos reafirmantes y luminosidad para líneas de expresión.' },
  { id: 'cat-despigmentante', name: 'Facial despigmentante', durationMin: 75, price: 0, category: 'Faciales', description: 'Unifica el tono y atenúa manchas con fotoprotección guiada.' },
  { id: 'cat-peeling', name: 'Peeling superficial', durationMin: 45, price: 0, category: 'Peelings', description: 'Renovación celular suave; incluye indicaciones de cuidado posterior.' },
  { id: 'cat-enzimatico', name: 'Peeling enzimático', durationMin: 40, price: 0, category: 'Peelings', description: 'Exfoliación delicada, ideal para pieles sensibles.' },
  { id: 'cat-dermaplaning', name: 'Dermaplaning', durationMin: 45, price: 0, category: 'Aparatología', description: 'Exfoliación mecánica que deja la piel suave y luminosa.' },
  { id: 'cat-microdermo', name: 'Microdermoabrasión', durationMin: 50, price: 0, category: 'Aparatología', description: 'Pulido superficial para textura y poros.' },
  { id: 'cat-radiofrecuencia', name: 'Radiofrecuencia facial', durationMin: 50, price: 0, category: 'Aparatología', description: 'Calor controlado para estimular firmeza.' },
  { id: 'cat-led', name: 'Terapia LED', durationMin: 30, price: 0, category: 'Aparatología', description: 'Luz LED calmante y regeneradora, sin tiempo de recuperación.' },
  { id: 'cat-masaje', name: 'Masaje facial con gua sha', durationMin: 45, price: 0, category: 'Relajación', description: 'Drenaje y relajación facial con técnica de gua sha.' },
  { id: 'cat-ojeras', name: 'Tratamiento de ojeras', durationMin: 40, price: 0, category: 'Faciales', description: 'Cuidado específico del contorno de ojos.' }
];

export function readList<T>(key: string, fallback: T[] = []): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v : fallback; } catch (e) { return fallback; }
}
export function readAvailability(): Availability {
  try { const v = JSON.parse(localStorage.getItem(LS.availability) || 'null'); return v && v.days ? v : DEFAULT_AVAILABILITY; } catch (e) { return DEFAULT_AVAILABILITY; }
}
export function saveList(key: string, syncKey: string, list: unknown) {
  assertWritable();
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* sin espacio */ }
  markSettingChanged(syncKey);
}

// Recordatorios automáticos por correo (los envía el Worker con cron; ver cloudflare-worker/license-worker.js).
export interface ReminderSettings { enabled: boolean; clinicName: string }
export function readReminderSettings(): ReminderSettings {
  try { const v = JSON.parse(localStorage.getItem('dermatique_reminder_settings') || 'null'); return v && typeof v.enabled === 'boolean' ? v : { enabled: false, clinicName: '' }; } catch (e) { return { enabled: false, clinicName: '' }; }
}
export function saveReminderSettings(v: ReminderSettings) { saveList('dermatique_reminder_settings', 'reminder_settings', v); }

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
