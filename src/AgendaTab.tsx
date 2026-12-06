import { GlassPillTabs } from './GlassPillTabs';
import { WhatsAppButton, MailMenu } from './ContactActions';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Plus, Trash2, X } from 'lucide-react';
import {
  ACTIVE_STATUSES, Appointment, ApptStatus, Availability, DEFAULT_AVAILABILITY, DEFAULT_SERVICES, SERVICE_CATALOG, LS, STATUS_LABEL, Service,
  addMinutes, parseLocal, readAvailability, readReminderSettings, saveList, saveReminderSettings, toDateKey, toLocalIso, uid
} from './agenda';
import { useStoredList } from './useStored';
import { deletePublicResponse, fetchPublicResponses, markPublicResponseConsumed, newToken, publicUrl, publishPublicLink } from './publicLinks';
import type { BookingPayload, BookingRequest } from './PublicPages';

export interface ClientRef { id: string; name: string; phone: string; email?: string; dateOfBirth?: string }

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const STATUS_STYLE: Record<ApptStatus, string> = {
  pendiente: 'border-l-[3px] border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200',
  confirmada: 'border-l-[3px] border-emerald-500 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
  completada: 'border-l-[3px] border-slate-400 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  cancelada: 'border-l-[3px] border-red-500 bg-red-500/10 text-red-800 line-through decoration-red-400/60 dark:text-red-200',
  no_asistio: 'border-l-[3px] border-rose-500 bg-rose-500/10 text-rose-800 dark:text-rose-200'
};
const waLink = (phone: string, text: string) => {
  const d = (phone || '').replace(/\D/g, ''); const to = d.length === 10 ? `52${d}` : d;
  return `https://wa.me/${to.length >= 10 ? to : ''}?text=${encodeURIComponent(text)}`;
};
const fmtTime = (iso: string) => parseLocal(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const fmtDay = (iso: string) => parseLocal(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const mondayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export function useAgendaData() {
  const [appointments, setAppointments] = useStoredList<Appointment>(LS.appointments, 'appointments');
  const [services, setServices] = useStoredList<Service>(LS.services, 'services', DEFAULT_SERVICES);
  const [availability, setAvailabilityState] = useState<Availability>(readAvailability);
  const setAvailability = (a: Availability) => { setAvailabilityState(a); try { localStorage.setItem(LS.availability, JSON.stringify(a)); } catch (e) { /* sin storage */ } import('./syncedSettings').then(m => m.markSettingChanged('availability')); };
  return { appointments, setAppointments, services, setServices, availability, setAvailability };
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl glass-panel p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-outfit text-lg font-bold text-slate-800 dark:text-white">{title}</h3><button type="button" onClick={onClose} className="p-1 text-slate-400"><X className="w-5 h-5" /></button></div>
        {children}
      </div>
    </div>, document.body);
}

const field = 'smart-input w-full text-xs py-2 px-3';
const lab = 'text-[10px] font-bold uppercase tracking-wider text-slate-400';

// ───────── Formulario de cita ─────────
function AppointmentModal({ initial, clients, services, onSave, onDelete, onClose }: {
  initial: Partial<Appointment>; clients: ClientRef[]; services: Service[];
  onSave: (a: Appointment) => void; onDelete?: () => void; onClose: () => void;
}) {
  const isEdit = !!initial.id;
  const [f, setF] = useState({
    patientId: initial.patientId || '', clientName: initial.clientName || '', phone: initial.phone || '', email: initial.email || '',
    serviceId: initial.serviceId || services[0]?.id || '', date: (initial.start || toLocalIso(new Date())).slice(0, 10),
    time: (initial.start || '').slice(11) || '10:00', status: (initial.status || 'confirmada') as ApptStatus, notes: initial.notes || ''
  });
  const svc = services.find(s => s.id === f.serviceId);
  const pick = (id: string) => { const c = clients.find(x => x.id === id); setF(p => ({ ...p, patientId: id, clientName: c ? c.name : p.clientName, phone: c?.phone || p.phone, email: c?.email || p.email })); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const start = `${f.date}T${f.time}`;
    const now = new Date().toISOString();
    onSave({
      id: initial.id || uid('apt'), patientId: f.patientId || undefined, clientName: f.clientName.trim(), phone: f.phone, email: f.email,
      serviceId: svc?.id, serviceName: svc?.name || initial.serviceName || 'Cita', start, end: addMinutes(start, svc?.durationMin || 60),
      status: f.status, notes: f.notes, source: initial.source || 'manual', slotResponseId: initial.slotResponseId,
      reminderSentAt: initial.reminderSentAt, createdAt: initial.createdAt || now, updatedAt: now
    });
  };
  return (
    <Modal title={isEdit ? 'Editar cita' : 'Nueva cita'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3" data-testid="appt-form">
        <label className="block space-y-1"><span className={lab}>Clienta registrada</span>
          <select className={field} value={f.patientId} onChange={e => pick(e.target.value)}><option value="">— Otra / nueva —</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={lab}>Nombre *</span><input required data-testid="appt-name" className={field} value={f.clientName} onChange={e => setF({ ...f, clientName: e.target.value })} /></label>
          <label className="space-y-1"><span className={lab}>Teléfono</span><input className={field} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        </div>
        <label className="block space-y-1"><span className={lab}>Servicio</span>
          <select className={field} value={f.serviceId} onChange={e => setF({ ...f, serviceId: e.target.value })}>{services.map(s => <option key={s.id} value={s.id}>{s.name} · {s.durationMin} min</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={lab}>Fecha</span><input type="date" required data-testid="appt-date" className={field} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label className="space-y-1"><span className={lab}>Hora</span><input type="time" required data-testid="appt-time" className={field} value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></label>
        </div>
        {isEdit && <label className="block space-y-1"><span className={lab}>Estado</span>
          <select className={field} value={f.status} onChange={e => setF({ ...f, status: e.target.value as ApptStatus })}>{(Object.keys(STATUS_LABEL) as ApptStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>}
        <label className="block space-y-1"><span className={lab}>Notas</span><textarea rows={2} className={field} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <div className="flex items-center justify-between pt-1">
          {onDelete ? <button type="button" onClick={onDelete} className="flex items-center gap-1 text-xs font-bold text-red-500"><Trash2 className="w-3.5 h-3.5" />Eliminar</button> : <span />}
          <button type="submit" data-testid="appt-save" className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-5 py-2 text-xs font-bold text-white">Guardar cita</button>
        </div>
      </form>
    </Modal>
  );
}

// ───────── Reservas en línea ─────────
function BookingPanel({ clinic, clients, appointments, setAppointments, services, availability, onChanged }: {
  clinic: string; clients: ClientRef[]; appointments: Appointment[]; setAppointments: (u: (p: Appointment[]) => Appointment[]) => void;
  services: Service[]; availability: Availability; onChanged: () => void;
}) {
  const [token, setToken] = useState(() => localStorage.getItem(LS.bookingToken) || '');
  const [reqs, setReqs] = useState<{ id: string; data: BookingRequest }[]>([]);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const url = token ? publicUrl('book', token) : '';

  const payload = (): BookingPayload => ({
    clinic, services, availability,
    busy: appointments.filter(a => ACTIVE_STATUSES.includes(a.status) && !a.slotResponseId).map(a => ({ start: a.start, end: a.end })),
    updatedAt: new Date().toISOString()
  });
  const publish = async (t: string) => { try { await publishPublicLink('booking', payload(), t); setError(''); } catch (e: any) { setError(String(e?.message || e)); } };
  const refresh = async (t = token) => { if (t) setReqs((await fetchPublicResponses<BookingRequest>(t, 'booking')).map(r => ({ id: r.id, data: r.data }))); };

  const enable = async () => { const t = newToken(); localStorage.setItem(LS.bookingToken, t); import('./syncedSettings').then(m => m.markSettingChanged('booking_token')); setToken(t); await publish(t); };
  // Mantiene el enlace al día (servicios, horarios y huecos ocupados) cuando algo cambia.
  useEffect(() => { if (!token) return; const h = setTimeout(() => { void publish(token); }, 700); return () => clearTimeout(h); }, [token, appointments, services, availability]);
  useEffect(() => { void refresh(); }, [token]);
  useEffect(() => { if (url) QRCode.toDataURL(url, { margin: 1, width: 180 }).then(setQr).catch(() => setQr('')); }, [url]);

  const accept = async (r: { id: string; data: BookingRequest }) => {
    const d = r.data; const now = new Date().toISOString();
    const known = clients.find(c => (c.phone || '').replace(/\D/g, '') === d.phone.replace(/\D/g, '') && d.phone);
    setAppointments(prev => [...prev, {
      id: uid('apt'), patientId: known?.id, clientName: d.name, phone: d.phone, email: d.email, serviceId: d.serviceId, serviceName: d.serviceName,
      start: d.start, end: d.end, status: 'confirmada', notes: d.notes, source: 'online', slotResponseId: `slot-${d.requestId}`, createdAt: now, updatedAt: now
    }]);
    await markPublicResponseConsumed(r.id); setReqs(p => p.filter(x => x.id !== r.id)); onChanged();
  };
  const reject = async (r: { id: string; data: BookingRequest }) => {
    await deletePublicResponse(`slot-${r.data.requestId}`); await deletePublicResponse(r.id); setReqs(p => p.filter(x => x.id !== r.id));
  };

  return (
    <div className="space-y-3" data-testid="booking-panel">
      {!token ? (
        <button type="button" data-testid="enable-booking" onClick={enable} className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-xs font-bold text-white">Activar reservas en línea</button>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-2">
            <input readOnly value={url} data-testid="booking-url" className="flex-1 bg-transparent text-[11px] outline-none" onFocus={e => e.currentTarget.select()} />
            <button type="button" onClick={() => navigator.clipboard?.writeText(url)} className="flex items-center gap-1 rounded-lg bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-600"><Copy className="w-3 h-3" />Copiar</button>
            <a href={waLink('', `Agenda tu cita aquí: ${url}`)} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">WhatsApp</a>
          </div>
          {qr && <img src={qr} alt="QR de reservas" className="h-24 w-24 rounded-xl border border-slate-200" />}
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex items-center justify-between"><p className={lab}>Solicitudes por confirmar ({reqs.length})</p><button type="button" onClick={() => refresh()} className="text-[11px] font-bold text-amber-600 underline">Actualizar</button></div>
          {reqs.map(r => (
            <div key={r.id} data-testid="booking-request" className="rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs space-y-1">
              <p className="font-bold text-slate-800">{r.data.name} · {r.data.phone}</p>
              <p className="text-slate-600">{r.data.serviceName} · {fmtDay(r.data.start)} {fmtTime(r.data.start)}</p>
              {r.data.notes && <p className="text-slate-500">“{r.data.notes}”</p>}
              <div className="flex gap-2 pt-1"><button type="button" data-testid="booking-accept" onClick={() => accept(r)} className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white">Confirmar</button><button type="button" onClick={() => reject(r)} className="rounded-lg border border-slate-300 px-3 py-1 font-bold text-slate-500">Rechazar</button></div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// ───────── Servicios y horarios ─────────
function ConfigPanel({ services, setServices, availability, setAvailability }: { services: Service[]; setServices: (s: Service[]) => void; availability: Availability; setAvailability: (a: Availability) => void }) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className={lab}>Servicios</p>
        {services.map((s, i) => {
          const upd = (patch: Partial<Service>) => setServices(services.map((x, j) => j === i ? { ...x, ...patch } : x));
          return (
          <div key={s.id} className="grid grid-cols-12 gap-2 rounded-xl border border-slate-200/70 dark:border-white/10 p-2.5">
            <input className={`${field} col-span-12 sm:col-span-6`} value={s.name} onChange={e => upd({ name: e.target.value })} placeholder="Nombre del servicio" />
            <input className={`${field} col-span-12 sm:col-span-6`} list="svc-categories" value={s.category || ''} onChange={e => upd({ category: e.target.value })} placeholder="Categoría (Faciales, Peelings…)" />
            <input type="number" min={10} step={5} className={`${field} col-span-5 sm:col-span-3`} value={s.durationMin} onChange={e => upd({ durationMin: Number(e.target.value) || 30 })} title="Minutos" placeholder="Min" />
            <input type="number" min={0} className={`${field} col-span-5 sm:col-span-3`} value={s.price} onChange={e => upd({ price: Number(e.target.value) || 0 })} title="Precio (0 = a consultar)" placeholder="Precio" />
            <button type="button" onClick={() => setServices(services.filter((_, j) => j !== i))} className="col-span-2 sm:col-span-1 sm:order-last text-red-500 flex items-center justify-center" aria-label="Quitar servicio"><Trash2 className="w-4 h-4" /></button>
            <input className={`${field} col-span-12 sm:col-span-5`} value={s.description || ''} onChange={e => upd({ description: e.target.value })} placeholder="Descripción breve (la ve la clienta)" />
          </div>
        ); })}
        <datalist id="svc-categories">{Array.from(new Set(services.map(x => x.category).filter(Boolean))).map(c => <option key={c} value={c as string} />)}</datalist>
        <button type="button" data-testid="add-service" onClick={() => setServices([...services, { id: uid('svc'), name: 'Nuevo servicio', durationMin: 60, price: 0 }])} className="flex items-center gap-1 text-xs font-bold text-amber-600"><Plus className="w-3.5 h-3.5" />Agregar servicio</button>
        <button type="button" data-testid="load-catalog" onClick={() => { const have = new Set(services.map(x => x.name.toLowerCase())); setServices([...services, ...SERVICE_CATALOG.filter(c => !have.has(c.name.toLowerCase())).map(c => ({ ...c, id: uid('svc') }))]); }} className="flex items-center gap-1 text-xs font-bold text-amber-600"><Plus className="w-3.5 h-3.5" />Cargar menú sugerido de tratamientos (precios por definir)</button>
      </div>
      <div className="space-y-2">
        <p className={lab}>Horario de atención</p>
        {[1, 2, 3, 4, 5, 6, 0].map(d => { const h = availability.days[String(d)]; return (
          <div key={d} className="grid grid-cols-12 items-center gap-2 text-xs">
            <label className="col-span-4 flex items-center gap-2"><input type="checkbox" checked={!!h} onChange={e => setAvailability({ ...availability, days: { ...availability.days, [d]: e.target.checked ? (DEFAULT_AVAILABILITY.days['1'] as any) : null } })} />{DAY_NAMES[d]}</label>
            {h ? (<><input type="time" className={`${field} col-span-4`} value={h.open} onChange={e => setAvailability({ ...availability, days: { ...availability.days, [d]: { ...h, open: e.target.value } } })} /><input type="time" className={`${field} col-span-4`} value={h.close} onChange={e => setAvailability({ ...availability, days: { ...availability.days, [d]: { ...h, close: e.target.value } } })} /></>) : <span className="col-span-8 text-slate-400">Cerrado</span>}
          </div>
        ); })}
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={lab}>Intervalo de citas (min)</span><input type="number" min={10} step={5} className={field} value={availability.slotMinutes} onChange={e => setAvailability({ ...availability, slotMinutes: Number(e.target.value) || 30 })} /></label>
          <label className="space-y-1"><span className={lab}>Aviso mínimo (horas)</span><input type="number" min={0} className={field} value={availability.minNoticeHours} onChange={e => setAvailability({ ...availability, minNoticeHours: Number(e.target.value) || 0 })} /></label>
        </div>
      </div>
    </div>
  );
}

// ───────── Recordatorios ─────────
export function RemindersPanel({ clinic, clients, appointments, setAppointments }: { clinic: string; clients: ClientRef[]; appointments: Appointment[]; setAppointments: (u: (p: Appointment[]) => Appointment[]) => void }) {
  const now = new Date(); const limit = now.getTime() + 48 * 3600000;
  const upcoming = appointments.filter(a => ACTIVE_STATUSES.includes(a.status) && parseLocal(a.start).getTime() > now.getTime() && parseLocal(a.start).getTime() <= limit).sort((a, b) => a.start.localeCompare(b.start));
  const md = (d: Date) => `${d.getMonth() + 1}-${d.getDate()}`;
  const today = md(now);
  const birthdays = clients.filter(c => c.dateOfBirth && (() => { const [, m, d] = c.dateOfBirth!.split('-').map(Number); return `${m}-${d}` === today; })());
  const sent = (id: string) => setAppointments(p => p.map(a => a.id === id ? { ...a, reminderSentAt: new Date().toISOString() } : a));
  const [auto, setAuto] = useState(() => readReminderSettings());
  const toggleAuto = (enabled: boolean) => { const v = { enabled, clinicName: clinic }; saveReminderSettings(v); setAuto(v); };
  return (
    <div className="space-y-3" data-testid="reminders-panel">
      <label className="flex items-start gap-3 rounded-xl border border-amber-200/70 bg-amber-50/60 dark:bg-white/5 dark:border-white/10 p-3 text-xs cursor-pointer">
        <input type="checkbox" data-testid="auto-reminders" className="mt-0.5 h-4 w-4 accent-amber-600" checked={auto.enabled} onChange={e => toggleAuto(e.target.checked)} />
        <span><b className="text-slate-800 dark:text-white">Enviar recordatorios por correo automáticamente</b><br /><span className="text-slate-500">Se envía solo, 24 horas antes, a las citas pendientes o confirmadas que tengan correo (entre 8:00 y 21:00). Funciona aunque la app esté cerrada. El aviso por WhatsApp sigue siendo manual por ahora.</span></span>
      </label>
      <p className={lab}>Citas en las próximas 48 h ({upcoming.length})</p>
      {upcoming.length === 0 && <p className="text-xs text-slate-400">No hay citas por recordar.</p>}
      {upcoming.map(a => {
        const msg = `Hola ${a.clientName.split(' ')[0]}, te recordamos tu cita de ${a.serviceName} el ${fmtDay(a.start)} a las ${fmtTime(a.start)} en ${clinic}. ¡Te esperamos!`;
        return (
          <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-2.5 text-xs">
            <div><p className="font-bold text-slate-800 dark:text-white">{a.clientName}</p><p className="text-slate-500">{fmtDay(a.start)} · {fmtTime(a.start)}{a.reminderSentAt ? ' · ✓ recordatorio enviado' : ''}</p></div>
            <div className="flex gap-1.5 shrink-0">
              <WhatsAppButton href={waLink(a.phone || '', msg)} onClick={() => sent(a.id)} testid="remind-wa" />
              {a.email && <MailMenu to={a.email} subject="Recordatorio de tu cita" body={msg} onUsed={() => sent(a.id)} />}
            </div>
          </div>
        );
      })}
      <p className={lab}>Cumpleaños de hoy ({birthdays.length})</p>
      {birthdays.map(c => (
        <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5 text-xs"><span className="font-bold">{c.name}</span>
          <WhatsAppButton href={waLink(c.phone, `¡Feliz cumpleaños ${c.name.split(' ')[0]}! 🎂 De parte de todo el equipo de ${clinic}, te deseamos un día increíble.`)} label="Felicitar" /></div>
      ))}
      {birthdays.length === 0 && <p className="text-xs text-slate-400">Nadie cumple años hoy.</p>}
    </div>
  );
}

// ───────── Pestaña Agenda ─────────
export function AgendaTab({ clinic, clients, data, onChanged }: { clinic: string; clients: ClientRef[]; data: ReturnType<typeof useAgendaData>; onChanged: () => void }) {
  const { appointments, setAppointments, services, setServices, availability, setAvailability } = data;
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [editing, setEditing] = useState<Partial<Appointment> | null>(null);
  const [section, setSection] = useState<'agenda' | 'online' | 'recordatorios' | 'config'>('agenda');
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i)), [weekStart]);
  const todayKey = toDateKey(new Date());
  const save = (a: Appointment) => {
    setAppointments(prev => prev.some(x => x.id === a.id) ? prev.map(x => x.id === a.id ? a : x) : [...prev, a]);
    setEditing(null); onChanged();
  };
  const remove = async (a: Appointment) => {
    if (!window.confirm('¿Eliminar esta cita?')) return;
    if (a.slotResponseId) await deletePublicResponse(a.slotResponseId);
    setAppointments(prev => prev.filter(x => x.id !== a.id)); setEditing(null); onChanged();
  };
  return (
    <div className="space-y-6" data-testid="agenda-tab">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div><h2 className="font-outfit text-2xl font-bold text-slate-800 dark:text-white">Agenda y citas</h2><p className="text-xs text-slate-500 dark:text-luxe-300">Calendario, reservas en línea y recordatorios.</p></div>
        <button type="button" data-testid="new-appt" onClick={() => setEditing({ start: `${todayKey}T10:00` })} className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-5 py-3 text-xs font-bold text-white shadow-md"><Plus className="w-4 h-4" />Nueva cita</button>
      </div>
      <GlassPillTabs value={section} onChange={k => setSection(k as any)} items={[{ id: 'agenda', label: 'Calendario', testid: 'agenda-sec-agenda' }, { id: 'online', label: 'Reservas en línea', testid: 'agenda-sec-online' }, { id: 'recordatorios', label: 'Recordatorios', testid: 'agenda-sec-recordatorios' }, { id: 'config', label: 'Servicios y horarios', testid: 'agenda-sec-config' }]} />

      {section === 'agenda' && (
        <div className="liquid-glass rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - 7))} className="p-2 rounded-lg hover:bg-slate-100"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => setWeekStart(mondayOf(new Date()))} className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-white"><CalendarDays className="w-4 h-4 text-amber-500" />{days[0].toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} – {days[6].toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</button>
            <button type="button" onClick={() => setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7))} className="p-2 rounded-lg hover:bg-slate-100"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {days.map(d => {
              const key = toDateKey(d);
              const list = appointments.filter(a => a.start.startsWith(key)).sort((a, b) => a.start.localeCompare(b.start));
              return (
                <div key={key} data-testid={`day-${key}`} className={`rounded-2xl border p-2 min-h-[120px] space-y-1.5 ${key === todayKey ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200/60 dark:border-white/10'}`}>
                  <button type="button" onClick={() => setEditing({ start: `${key}T10:00` })} className="w-full text-left"><span className="block text-[10px] uppercase tracking-wider text-slate-400">{d.toLocaleDateString('es-MX', { weekday: 'short' })}</span><span className="block text-lg font-bold leading-none text-slate-800 dark:text-white">{d.getDate()}</span></button>
                  {list.map(a => (
                    <button key={a.id} type="button" data-testid="appt-card" onClick={() => setEditing(a)} className={`w-full rounded-lg px-2 py-1.5 text-left text-[11px] leading-tight ${STATUS_STYLE[a.status]}`}>
                      <span className="block font-bold">{fmtTime(a.start)} · {a.clientName}</span><span className="block opacity-80 truncate">{a.serviceName}{a.source === 'online' ? ' · en línea' : ''}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {section === 'online' && <div className="liquid-glass rounded-3xl p-5"><BookingPanel clinic={clinic} clients={clients} appointments={appointments} setAppointments={setAppointments} services={services} availability={availability} onChanged={onChanged} /></div>}
      {section === 'recordatorios' && <div className="liquid-glass rounded-3xl p-5"><RemindersPanel clinic={clinic} clients={clients} appointments={appointments} setAppointments={setAppointments} /></div>}
      {section === 'config' && <div className="liquid-glass rounded-3xl p-5"><ConfigPanel services={services} setServices={setServices} availability={availability} setAvailability={setAvailability} /></div>}

      {editing && <AppointmentModal initial={editing} clients={clients} services={services} onSave={save} onDelete={editing.id ? () => remove(editing as Appointment) : undefined} onClose={() => setEditing(null)} />}
    </div>
  );
}
void saveList;
