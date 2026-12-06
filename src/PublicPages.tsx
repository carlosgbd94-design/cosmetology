import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Moon, Sun, CalendarDays } from 'lucide-react';
import { GlassPillTabs } from './GlassPillTabs';
import { fetchPublicLink, fetchPublicResponses, submitPublicResponse } from './publicLinks';
import { Availability, BusySlot, Service, computeSlots, parseLocal, pad, toDateKey, addMinutes, uid } from './agenda';

// Páginas públicas para clientas: sin login, sin licencia, sin instalar nada (se abren desde un enlace).
const Shell = ({ clinic, children, wide }: { clinic?: string; children: React.ReactNode; wide?: boolean }) => (
  <div className="public-shell min-h-screen text-slate-800 dark:text-luxe-100">
    <div className={`mx-auto w-full ${wide ? 'max-w-5xl' : 'max-w-md'} px-4 py-6 space-y-6`}>
      <p className="text-center font-outfit text-[11px] font-bold uppercase tracking-[0.28em] text-amber-700 dark:text-amber-300">{clinic || 'Xarixuri Cosmetología'}</p>
      {children}
    </div>
  </div>
);
const Loading = () => <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>;
const NotFound = () => (
  <Shell><div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-2">
    <p className="font-bold">Este enlace no está disponible</p>
    <p className="text-sm text-slate-500">Pudo haber vencido o cambiado. Pide un enlace nuevo a tu cosmetóloga.</p>
  </div></Shell>
);

// ───────────────────────── Portal de rutina ─────────────────────────
export interface RoutineStepPublic { phase: string; product: string; brand: string; actives: string; how: string; freq: string; photo?: string }
export interface RoutinePayload { clinic: string; name: string; am: RoutineStepPublic[]; pm: RoutineStepPublic[]; notes?: string; clinicPhone?: string; updatedAt: string }

export function RoutinePortalPage({ token }: { token: string }) {
  const [data, setData] = useState<RoutinePayload | null | undefined>(undefined);
  const [tab, setTab] = useState<'am' | 'pm'>(() => (new Date().getHours() >= 17 || new Date().getHours() < 5 ? 'pm' : 'am'));
  const today = toDateKey(new Date());
  const doneKey = `routine_done_${token}_${today}`;
  const [done, setDone] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(doneKey) || '{}'); } catch (e) { return {}; } });

  // Aviso de rutina nueva: si la cosmetóloga la actualizó desde la última visita, se muestra un aviso una vez.
  const [isNew, setIsNew] = useState(false);
  useEffect(() => {
    fetchPublicLink<RoutinePayload>(token, 'routine').then(d => {
      setData(d);
      if (!d) return;
      const seenKey = `routine_seen_${token}`;
      const seen = localStorage.getItem(seenKey);
      if (seen && seen !== d.updatedAt) setIsNew(true);
      try { localStorage.setItem(seenKey, d.updatedAt); } catch (e) { /* sin storage */ }
    });
  }, [token]);

  const toggle = (k: string) => {
    const next = { ...done, [k]: !done[k] };
    setDone(next);
    try { localStorage.setItem(doneKey, JSON.stringify(next)); } catch (e) { /* sin storage */ }
    const count = (p: string, n: number) => Array.from({ length: n }, (_, i) => next[`${p}${i}`]).filter(Boolean).length;
    // Apego: la cosmetóloga ve cuántos pasos se cumplieron cada día (una sola fila por día).
    submitPublicResponse(token, 'adherence', { date: today, amDone: count('am', data?.am.length || 0), amTotal: data?.am.length || 0, pmDone: count('pm', data?.pm.length || 0), pmTotal: data?.pm.length || 0 }, { id: `adh-${token}-${today}` }).catch(() => {});
  };

  if (data === undefined) return <Loading />;
  if (!data) return <NotFound />;
  const steps = tab === 'am' ? data.am : data.pm;
  const doneCount = steps.filter((_, i) => done[`${tab}${i}`]).length;

  return (
    <Shell clinic={data.clinic}>
      <div className="text-center space-y-1">
        <h1 className="font-outfit text-2xl font-bold" data-testid="portal-title">Tu rutina, {data.name}</h1>
        <p className="text-sm text-slate-500">Sigue los pasos en orden. Marca cada uno al terminar.</p>
      </div>
      {isNew && <p data-testid="portal-new" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-center text-sm font-semibold text-amber-700">✨ Tu cosmetóloga actualizó tu rutina. Revisa los pasos de hoy.</p>}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">
        {(['am', 'pm'] as const).map(t => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-all ${tab === t ? 'bg-white shadow text-amber-700' : 'text-slate-500'}`}>
            {t === 'am' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}{t === 'am' ? 'Día' : 'Noche'}
          </button>
        ))}
      </div>
      {steps.length === 0 ? <p className="text-center text-sm text-slate-400 py-6">No hay pasos para este momento del día.</p> : (
        <>
          <p className="text-xs font-bold text-slate-400 text-center" data-testid="portal-progress">{doneCount} de {steps.length} pasos hoy</p>
          <ol className="space-y-3">
            {steps.map((s, i) => {
              const k = `${tab}${i}`;
              return (
                <li key={k} className={`rounded-2xl border bg-white p-4 shadow-sm transition-all ${done[k] ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'}`}>
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-700">{i + 1}</span>
                    {s.photo && <img src={s.photo} alt={s.product} data-testid="portal-photo" className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover" />}
                    <div className="flex-1 space-y-0.5">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">{s.phase}</p>
                      <p className="font-bold leading-tight">{s.product}</p>
                      {(s.brand || s.actives) && <p className="text-xs text-slate-400">{[s.brand, s.actives].filter(Boolean).join(' · ')}</p>}
                      {s.how && <p className="pt-1 text-sm text-slate-700">{s.how}</p>}
                      {s.freq && <p className="text-xs font-semibold text-slate-500">{s.freq}</p>}
                      {data.clinicPhone && <a data-testid="portal-reorder" href={`https://wa.me/${data.clinicPhone.replace(/\D/g, '').length === 10 ? '52' : ''}${data.clinicPhone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola, quisiera reponer ${s.product}`)}`} target="_blank" rel="noopener noreferrer" className="inline-block pt-1 text-xs font-bold text-emerald-700 underline">Pedir de nuevo por WhatsApp</a>}
                    </div>
                    <button type="button" data-testid={`portal-done-${k}`} onClick={() => toggle(k)} aria-label="Marcar paso" className={`h-8 w-8 shrink-0 rounded-full border-2 flex items-center justify-center ${done[k] ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 text-transparent'}`}>
                      <CheckCircle2 className="h-5 w-5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {data.notes && <p className="rounded-2xl bg-white border border-slate-200 p-4 text-sm text-slate-600">{data.notes}</p>}
    </Shell>
  );
}

// ───────────────────────── Historia clínica por enlace ─────────────────────────
export interface IntakeAnswers {
  firstName: string; lastName: string; dateOfBirth: string; phone: string; email: string;
  reason: string; allergies: string; medications: string; conditions: string; pregnancy: string;
  currentRoutine: string; sun: string; water: string; sleep: string; smoking: string; notes: string;
}
export const EMPTY_INTAKE: IntakeAnswers = { firstName: '', lastName: '', dateOfBirth: '', phone: '', email: '', reason: '', allergies: '', medications: '', conditions: '', pregnancy: 'no', currentRoutine: '', sun: '', water: '', sleep: '', smoking: 'no', notes: '' };

export function IntakeFormPage({ token }: { token: string }) {
  const [info, setInfo] = useState<{ clinic: string } | null | undefined>(undefined);
  const [a, setA] = useState<IntakeAnswers>(EMPTY_INTAKE);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  useEffect(() => { fetchPublicLink<{ clinic: string }>(token, 'intake').then(d => setInfo(d)); }, [token]);
  const set = (k: keyof IntakeAnswers) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setA(prev => ({ ...prev, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('sending');
    try { await submitPublicResponse(token, 'intake', a, { encrypt: true }); setStatus('sent'); } catch (err) { console.error(err); setStatus('error'); }
  };

  if (info === undefined) return <Loading />;
  if (!info) return <NotFound />;
  if (status === 'sent') return (
    <Shell clinic={info.clinic}><div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-8 text-center space-y-2" data-testid="intake-sent">
      <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
      <p className="font-bold text-emerald-700">¡Gracias, {a.firstName}!</p>
      <p className="text-sm text-emerald-600">Recibimos tu historia clínica. Tu cosmetóloga la revisará antes de tu cita.</p>
    </div></Shell>
  );
  const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-400';
  const label = 'text-[11px] font-bold uppercase tracking-wider text-slate-400';
  return (
    <Shell clinic={info.clinic}>
      <div className="text-center space-y-1"><h1 className="font-outfit text-2xl font-bold">Historia clínica</h1><p className="text-sm text-slate-500">Respóndela desde tu celular antes de tu cita. Tus datos son confidenciales.</p></div>
      <form onSubmit={submit} className="space-y-4" data-testid="intake-form">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={label}>Nombre *</span><input required className={input} value={a.firstName} onChange={set('firstName')} /></label>
          <label className="space-y-1"><span className={label}>Apellidos *</span><input required className={input} value={a.lastName} onChange={set('lastName')} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={label}>Fecha de nacimiento</span><input type="date" className={input} value={a.dateOfBirth} onChange={set('dateOfBirth')} /></label>
          <label className="space-y-1"><span className={label}>Teléfono *</span><input required type="tel" className={input} value={a.phone} onChange={set('phone')} /></label>
        </div>
        <label className="block space-y-1"><span className={label}>Correo</span><input type="email" className={input} value={a.email} onChange={set('email')} /></label>
        <label className="block space-y-1"><span className={label}>¿Qué te gustaría mejorar de tu piel?</span><textarea rows={2} className={input} value={a.reason} onChange={set('reason')} /></label>
        <label className="block space-y-1"><span className={label}>Alergias (productos, ingredientes, látex, fragancias…)</span><textarea rows={2} className={input} value={a.allergies} onChange={set('allergies')} placeholder="Escribe «ninguna» si no tienes" /></label>
        <label className="block space-y-1"><span className={label}>Medicamentos que tomas o usas en la piel</span><textarea rows={2} className={input} value={a.medications} onChange={set('medications')} /></label>
        <label className="block space-y-1"><span className={label}>Condiciones médicas o cirugías</span><textarea rows={2} className={input} value={a.conditions} onChange={set('conditions')} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1"><span className={label}>Embarazo / lactancia</span><select className={input} value={a.pregnancy} onChange={set('pregnancy')}><option value="no">No</option><option value="embarazo">Embarazo</option><option value="lactancia">Lactancia</option></select></label>
          <label className="space-y-1"><span className={label}>¿Fumas?</span><select className={input} value={a.smoking} onChange={set('smoking')}><option value="no">No</option><option value="ocasional">Ocasional</option><option value="si">Sí</option></select></label>
        </div>
        <label className="block space-y-1"><span className={label}>Tu rutina actual de cuidado facial</span><textarea rows={3} className={input} value={a.currentRoutine} onChange={set('currentRoutine')} /></label>
        <div className="grid grid-cols-3 gap-3">
          <label className="space-y-1"><span className={label}>Sol</span><select className={input} value={a.sun} onChange={set('sun')}><option value="">—</option><option>Poco</option><option>Moderado</option><option>Mucho</option></select></label>
          <label className="space-y-1"><span className={label}>Agua / día</span><select className={input} value={a.water} onChange={set('water')}><option value="">—</option><option>Menos de 1 L</option><option>1–2 L</option><option>Más de 2 L</option></select></label>
          <label className="space-y-1"><span className={label}>Sueño</span><select className={input} value={a.sleep} onChange={set('sleep')}><option value="">—</option><option>Menos de 6 h</option><option>6–8 h</option><option>Más de 8 h</option></select></label>
        </div>
        <label className="block space-y-1"><span className={label}>Algo más que debamos saber</span><textarea rows={2} className={input} value={a.notes} onChange={set('notes')} /></label>
        {status === 'error' && <p className="text-sm text-red-600">No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.</p>}
        <button type="submit" disabled={status === 'sending'} className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 py-3 font-bold text-white disabled:opacity-60">{status === 'sending' ? 'Enviando…' : 'Enviar historia clínica'}</button>
      </form>
    </Shell>
  );
}

// ───────────────────────── Reservas en línea ─────────────────────────
export interface BookingPayload { clinic: string; services: Service[]; availability: Availability; busy: BusySlot[]; updatedAt: string }
export interface BookingRequest { requestId: string; name: string; phone: string; email: string; serviceId: string; serviceName: string; start: string; end: string; notes: string }

const SERVICE_PART = (h: number) => (h < 12 ? 'Mañana' : h < 18 ? 'Tarde' : 'Noche');
const icsStamp = (iso: string) => iso.replace(/[-:]/g, '').slice(0, 13) + '00';
const money0 = (n: number) => (n > 0 ? `$${n.toLocaleString('es-MX')}` : 'Precio a consultar');

export function BookingPage({ token }: { token: string }) {
  const [data, setData] = useState<BookingPayload | null | undefined>(undefined);
  const [liveBusy, setLiveBusy] = useState<BusySlot[]>([]);
  const [serviceId, setServiceId] = useState('');
  const [cat, setCat] = useState('Todos');
  const [dateKey, setDateKey] = useState('');
  const [slot, setSlot] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', notes: '' });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error' | 'taken'>('idle');

  const load = async () => {
    const d = await fetchPublicLink<BookingPayload>(token, 'booking');
    setData(d);
    if (d) {
      const slots = await fetchPublicResponses<BusySlot>(token, 'slot', true);
      setLiveBusy(slots.map(s => s.data));
    }
  };
  useEffect(() => { void load(); }, [token]);

  const service = data?.services.find(s => s.id === serviceId);
  const busy = useMemo(() => [...(data?.busy || []), ...liveBusy], [data, liveBusy]);
  const slots = useMemo(() => (data && service && dateKey ? computeSlots(dateKey, service.durationMin, data.availability, busy) : []), [data, service, dateKey, busy]);
  const days = useMemo(() => {
    const out: string[] = []; const now = new Date();
    for (let i = 0; i < 28; i++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i); if (data?.availability.days[String(d.getDay())]) out.push(toDateKey(d)); }
    return out;
  }, [data]);
  const categories = useMemo(() => ['Todos', ...Array.from(new Set((data?.services || []).map(s => s.category).filter(Boolean) as string[]))], [data]);
  const shown = (data?.services || []).filter(s => cat === 'Todos' || s.category === cat);
  const grouped = useMemo(() => {
    const g: Record<string, string[]> = { Mañana: [], Tarde: [], Noche: [] };
    slots.forEach(t => g[SERVICE_PART(parseLocal(t).getHours())].push(t));
    return Object.entries(g).filter(([, v]) => v.length);
  }, [slots]);
  const step = !service ? 1 : !slot ? 2 : 3;
  const endIso = service && slot ? addMinutes(slot, service.durationMin) : '';
  const fmtT = (iso: string) => parseLocal(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  const fmtD = (iso: string) => parseLocal(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!service || !slot) return;
    setStatus('sending');
    try {
      await load(); // revalida horarios justo antes de reservar
      const fresh = await fetchPublicResponses<BusySlot>(token, 'slot', true);
      const end = addMinutes(slot, service.durationMin);
      const clash = [...(data?.busy || []), ...fresh.map(f => f.data)].some(b => slot < b.end && end > b.start);
      if (clash) { setStatus('taken'); setSlot(''); return; }
      const requestId = uid('req');
      const req: BookingRequest = { requestId, name: form.name, phone: form.phone, email: form.email, serviceId: service.id, serviceName: service.name, start: slot, end, notes: form.notes };
      await submitPublicResponse(token, 'slot', { start: slot, end }, { id: `slot-${requestId}` });
      await submitPublicResponse(token, 'booking', req, { encrypt: true, id: requestId });
      setStatus('sent');
    } catch (err) { console.error(err); setStatus('error'); }
  };

  const downloadIcs = () => {
    if (!service || !slot) return;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Reserva//ES', 'BEGIN:VEVENT', `UID:${slot}-${token}@reserva`, `DTSTAMP:${icsStamp(new Date().toISOString())}Z`, `DTSTART:${icsStamp(slot)}`, `DTEND:${icsStamp(endIso)}`, `SUMMARY:${service.name} · ${data?.clinic || ''}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'mi-cita.ics'; a.click();
  };

  if (data === undefined) return <Loading />;
  if (!data) return <NotFound />;
  if (status === 'sent') return (
    <Shell clinic={data.clinic}>
      <div className="book-ticket" data-testid="booking-sent">
        <div className="book-check"><CheckCircle2 className="h-9 w-9" /></div>
        <h1 className="font-outfit text-2xl font-bold">¡Solicitud enviada!</h1>
        <p className="text-sm text-slate-500">Tu cosmetóloga confirmará tu cita muy pronto.</p>
        <div className="book-ticket-rows">
          <div><span>Servicio</span><b>{service?.name}</b></div>
          <div><span>Día</span><b className="first-letter:uppercase">{fmtD(slot)}</b></div>
          <div><span>Hora</span><b>{fmtT(slot)} – {fmtT(endIso)}</b></div>
        </div>
        <button type="button" onClick={downloadIcs} className="book-ghost"><CalendarDays className="h-4 w-4" /> Agregar a mi calendario</button>
      </div>
    </Shell>
  );

  const steps = ['Tratamiento', 'Día y hora', 'Tus datos'];
  return (
    <Shell clinic={data.clinic} wide>
      <header className="text-center space-y-3">
        <span className="chip chip-glass chip-bare">Reserva en línea</span>
        <h1 className="h-display text-3xl sm:text-4xl">Agenda tu cita</h1>
        <p className="mx-auto max-w-md text-sm text-slate-500">Elige tu tratamiento, el día y la hora. Tu cita se confirma por WhatsApp.</p>
        <ol className="book-steps" aria-label="Progreso">
          {steps.map((t, i) => <li key={t} data-state={step > i + 1 ? 'done' : step === i + 1 ? 'now' : 'next'}><i>{step > i + 1 ? '✓' : i + 1}</i><span>{t}</span></li>)}
        </ol>
      </header>

      <form onSubmit={submit} id="book-form" className="grid gap-6 lg:grid-cols-[1fr_340px] items-start" data-testid="booking-form">
        <div className="space-y-6 min-w-0">
          <section className="book-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="book-h"><b>1</b> Tratamiento</h2>
              {categories.length > 2 && <GlassPillTabs value={cat} onChange={setCat} items={categories.map(c => ({ id: c, label: c }))} />}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {shown.map(s => (
                <button key={s.id} type="button" data-testid={`booking-service-${s.id}`} data-on={serviceId === s.id} onClick={() => { setServiceId(s.id); setSlot(''); }} className="book-svc">
                  <span className="flex items-start justify-between gap-2"><b className="font-outfit text-[15px] leading-snug">{s.name}</b><i className="book-radio" /></span>
                  {s.description && <span className="block text-xs leading-relaxed text-slate-500">{s.description}</span>}
                  <span className="mt-1 flex flex-wrap items-center gap-1.5"><span className="chip chip-ink chip-bare">{s.durationMin} min</span><span className="chip chip-bare">{money0(s.price)}</span>{s.category && <span className="text-[10px] uppercase tracking-wider text-slate-400">{s.category}</span>}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="book-card space-y-4" data-locked={!service}>
            <h2 className="book-h"><b>2</b> Día y hora</h2>
            {!service ? <p className="text-sm text-slate-400">Primero elige un tratamiento.</p> : (<>
              <div className="book-days">
                {days.map(k => { const d = parseLocal(`${k}T00:00`); return (
                  <button key={k} type="button" data-testid={`booking-day-${k}`} data-on={dateKey === k} onClick={() => { setDateKey(k); setSlot(''); }}>
                    <span>{d.toLocaleDateString('es-MX', { weekday: 'short' })}</span><b>{d.getDate()}</b><span>{d.toLocaleDateString('es-MX', { month: 'short' })}</span>
                  </button>
                ); })}
              </div>
              {status === 'taken' && <p className="text-sm text-red-600">Ese horario acaba de ocuparse. Elige otro.</p>}
              {dateKey && (grouped.length === 0 ? <p className="text-sm text-slate-400">No hay horarios libres este día.</p> : grouped.map(([part, list]) => (
                <div key={part} className="space-y-2"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">{part}</p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {list.map(t => <button key={t} type="button" data-testid={`booking-slot-${t}`} data-on={slot === t} onClick={() => setSlot(t)} className="book-slot">{fmtT(t)}</button>)}
                  </div></div>
              )))}
            </>)}
          </section>

          <section className="book-card space-y-3" data-locked={!slot}>
            <h2 className="book-h"><b>3</b> Tus datos</h2>
            {!slot ? <p className="text-sm text-slate-400">Elige día y hora para continuar.</p> : (<>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="book-f"><span>Nombre completo</span><input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Como te gusta que te llamemos" /></label>
                <label className="book-f"><span>WhatsApp</span><input required type="tel" inputMode="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="10 dígitos" /></label>
              </div>
              <label className="book-f"><span>Correo (opcional)</span><input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="para enviarte el recordatorio" /></label>
              <label className="book-f"><span>Comentarios (opcional)</span><textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Alergias, dudas o lo que quieras contarnos" /></label>
              {status === 'error' && <p className="text-sm text-red-600">No se pudo enviar. Inténtalo de nuevo.</p>}
            </>)}
          </section>
        </div>

        <aside className="book-summary lg:sticky lg:top-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-amber-700">Tu cita</p>
          <dl className="space-y-3">
            <div><dt>Tratamiento</dt><dd>{service ? service.name : <em>Sin elegir</em>}</dd></div>
            <div><dt>Día</dt><dd className="first-letter:uppercase">{slot ? fmtD(slot) : dateKey ? fmtD(`${dateKey}T00:00`) : <em>Sin elegir</em>}</dd></div>
            <div><dt>Hora</dt><dd>{slot ? `${fmtT(slot)} – ${fmtT(endIso)}` : <em>Sin elegir</em>}</dd></div>
            <div><dt>Inversión</dt><dd>{service ? money0(service.price) : <em>—</em>}</dd></div>
          </dl>
          <button type="submit" form="book-form" disabled={status === 'sending' || !slot || !form.name || !form.phone} className="book-cta">
            {status === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />} {status === 'sending' ? 'Enviando…' : 'Solicitar mi cita'}
          </button>
          <p className="text-[11px] leading-relaxed text-slate-400">Al solicitar, aceptas que te contactemos por WhatsApp para confirmar. Tus datos viajan cifrados.</p>
        </aside>
      </form>
    </Shell>
  );
}
