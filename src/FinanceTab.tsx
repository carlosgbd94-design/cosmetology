import { useMemo, useState } from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { pdf } from '@react-pdf/renderer';
import { Appointment, LS, Payment, Service, SessionPackage, money, toDateKey, uid } from './agenda';
import { useStoredList } from './useStored';
import { ReceiptPDF } from './ReceiptPDF';
import type { ClientRef } from './AgendaTab';

const field = 'smart-input w-full text-xs py-2 px-3';
const lab = 'text-[10px] font-bold uppercase tracking-wider text-slate-400';
const DEFAULT_LOGO = 'https://raw.githubusercontent.com/carlosgbd94-design/Logos/refs/heads/main/logo_xarixuri_cosmetolog_a-removebg-preview.png';

export function useFinanceData() {
  const [payments, setPayments] = useStoredList<Payment>(LS.payments, 'payments');
  const [packages, setPackages] = useStoredList<SessionPackage>(LS.packages, 'packages');
  return { payments, setPayments, packages, setPackages };
}

// Saldo de una cita = precio del servicio − lo cobrado con ese appointmentId.
export function apptBalance(a: Appointment, services: Service[], payments: Payment[]): number {
  const price = services.find(s => s.id === a.serviceId)?.price || 0;
  return Math.max(0, price - payments.filter(p => p.appointmentId === a.id).reduce((t, p) => t + p.amount, 0));
}
export const packageBalance = (pk: SessionPackage, payments: Payment[]) => Math.max(0, pk.price - payments.filter(p => p.packageId === pk.id).reduce((t, p) => t + p.amount, 0));

export function FinanceTab({ clinic, clients, appointments, services, data, onNotify }: {
  clinic: string; clients: ClientRef[]; appointments: Appointment[]; services: Service[]; data: ReturnType<typeof useFinanceData>; onNotify: (m: string, t?: 'success' | 'error') => void;
}) {
  const { payments, setPayments, packages, setPackages } = data;
  const blank = { clientName: '', patientId: '', concept: '', amount: '', method: 'efectivo' as Payment['method'], date: toDateKey(new Date()), appointmentId: '', packageId: '' };
  const [pf, setPf] = useState(blank);
  const [pk, setPk] = useState({ clientName: '', patientId: '', name: '', sessions: '4', price: '', payNow: true });
  const month = toDateKey(new Date()).slice(0, 7);

  const pending = useMemo(() => appointments.filter(a => ['confirmada', 'completada'].includes(a.status)).map(a => ({ a, bal: apptBalance(a, services, payments) })).filter(x => x.bal > 0 && x.a.start.slice(0, 10) <= toDateKey(new Date())), [appointments, services, payments]);
  const monthTotal = payments.filter(p => p.date.startsWith(month)).reduce((t, p) => t + p.amount, 0);
  const byMethod = payments.filter(p => p.date.startsWith(month)).reduce<Record<string, number>>((m, p) => ({ ...m, [p.method]: (m[p.method] || 0) + p.amount }), {});

  const pickClient = (id: string, set: (f: any) => void, f: any) => { const c = clients.find(x => x.id === id); set({ ...f, patientId: id, clientName: c ? c.name : f.clientName }); };
  const addPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(pf.amount);
    if (!(amount > 0)) { onNotify('Escribe un monto mayor a cero.', 'error'); return; }
    setPayments(prev => [{ id: uid('pay'), clientName: pf.clientName.trim(), patientId: pf.patientId || undefined, concept: pf.concept.trim() || 'Servicio', amount, method: pf.method, date: pf.date, appointmentId: pf.appointmentId || undefined, packageId: pf.packageId || undefined }, ...prev]);
    setPf(blank); onNotify('Pago registrado.');
  };
  const addPackage = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(pk.price); const total = Math.max(1, Math.floor(Number(pk.sessions)));
    if (!pk.clientName.trim() || !(price >= 0)) { onNotify('Completa clienta y precio del paquete.', 'error'); return; }
    const id = uid('pkg');
    setPackages(prev => [{ id, clientName: pk.clientName.trim(), patientId: pk.patientId || undefined, name: pk.name.trim() || `Paquete de ${total} sesiones`, sessionsTotal: total, sessionsUsed: 0, price, createdAt: new Date().toISOString() }, ...prev]);
    if (pk.payNow && price > 0) setPayments(prev => [{ id: uid('pay'), clientName: pk.clientName.trim(), patientId: pk.patientId || undefined, concept: `Paquete: ${pk.name.trim() || total + ' sesiones'}`, amount: price, method: 'efectivo', date: toDateKey(new Date()), packageId: id }, ...prev]);
    setPk({ clientName: '', patientId: '', name: '', sessions: '4', price: '', payNow: true }); onNotify('Paquete creado.');
  };
  const receipt = async (p: Payment) => {
    try {
      const logo = localStorage.getItem('dermatique_clinic_logo') || DEFAULT_LOGO;
      const folio = `R-${p.date.replace(/-/g, '')}-${p.id.slice(-4).toUpperCase()}`;
      const apt = p.appointmentId ? appointments.find(a => a.id === p.appointmentId) : undefined;
      const pkg = p.packageId ? packages.find(x => x.id === p.packageId) : undefined;
      const bal = apt ? apptBalance(apt, services, payments) : pkg ? packageBalance(pkg, payments) : undefined;
      const blob = await pdf(<ReceiptPDF clinicName={clinic} logoUrl={logo} payment={p} folio={folio} balance={bal} />).toBlob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Recibo_${folio}.pdf`; a.click();
    } catch (e) { console.error(e); onNotify('No se pudo generar el recibo.', 'error'); }
  };

  return (
    <div className="space-y-6" data-testid="finance-tab">
      <div><h2 className="font-outfit text-2xl font-bold text-slate-800 dark:text-white">Pagos y paquetes</h2><p className="text-xs text-slate-500 dark:text-luxe-300">Cobros por sesión o paquete, saldos pendientes y recibos en PDF.</p></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="liquid-glass rounded-2xl p-4"><p className={lab}>Ingresos del mes</p><p className="text-xl font-bold text-slate-900 dark:text-white" data-testid="month-total">{money(monthTotal)}</p></div>
        {(['efectivo', 'tarjeta', 'transferencia'] as const).map(m => <div key={m} className="liquid-glass rounded-2xl p-4"><p className={lab}>{m}</p><p className="text-lg font-bold text-slate-800 dark:text-white">{money(byMethod[m] || 0)}</p></div>)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={addPayment} className="liquid-glass rounded-3xl p-5 space-y-3" data-testid="payment-form">
          <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Registrar pago</p>
          <label className="block space-y-1"><span className={lab}>Clienta registrada</span><select className={field} value={pf.patientId} onChange={e => pickClient(e.target.value, setPf, pf)}><option value="">— Otra —</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1"><span className={lab}>Nombre *</span><input required data-testid="pay-name" className={field} value={pf.clientName} onChange={e => setPf({ ...pf, clientName: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>Monto (MXN) *</span><input required type="number" step="0.01" data-testid="pay-amount" className={field} value={pf.amount} onChange={e => setPf({ ...pf, amount: e.target.value })} /></label>
          </div>
          <label className="block space-y-1"><span className={lab}>Concepto</span><input className={field} value={pf.concept} onChange={e => setPf({ ...pf, concept: e.target.value })} placeholder="Limpieza facial, producto..." /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1"><span className={lab}>Forma de pago</span><select className={field} value={pf.method} onChange={e => setPf({ ...pf, method: e.target.value as Payment['method'] })}><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option><option value="otro">Otro</option></select></label>
            <label className="space-y-1"><span className={lab}>Fecha</span><input type="date" className={field} value={pf.date} onChange={e => setPf({ ...pf, date: e.target.value })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1"><span className={lab}>Aplicar a cita</span><select className={field} value={pf.appointmentId} onChange={e => setPf({ ...pf, appointmentId: e.target.value })}><option value="">— Ninguna —</option>{appointments.filter(a => !pf.clientName || a.clientName === pf.clientName).slice(-30).reverse().map(a => <option key={a.id} value={a.id}>{a.start.slice(0, 10)} · {a.serviceName}</option>)}</select></label>
            <label className="space-y-1"><span className={lab}>Aplicar a paquete</span><select className={field} value={pf.packageId} onChange={e => setPf({ ...pf, packageId: e.target.value })}><option value="">— Ninguno —</option>{packages.filter(p => !pf.clientName || p.clientName === pf.clientName).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          </div>
          <button type="submit" data-testid="pay-save" className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-5 py-2.5 text-xs font-bold text-white"><Plus className="w-4 h-4" />Registrar pago</button>
        </form>

        <form onSubmit={addPackage} className="liquid-glass rounded-3xl p-5 space-y-3" data-testid="package-form">
          <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Nuevo paquete de sesiones</p>
          <label className="block space-y-1"><span className={lab}>Clienta registrada</span><select className={field} value={pk.patientId} onChange={e => pickClient(e.target.value, setPk, pk)}><option value="">— Otra —</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="block space-y-1"><span className={lab}>Nombre *</span><input required data-testid="pkg-name" className={field} value={pk.clientName} onChange={e => setPk({ ...pk, clientName: e.target.value })} /></label>
          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-3 space-y-1"><span className={lab}>Paquete</span><input className={field} value={pk.name} onChange={e => setPk({ ...pk, name: e.target.value })} placeholder="Tratamiento despigmentante" /></label>
            <label className="space-y-1"><span className={lab}>Sesiones</span><input type="number" min={1} data-testid="pkg-sessions" className={field} value={pk.sessions} onChange={e => setPk({ ...pk, sessions: e.target.value })} /></label>
            <label className="col-span-2 space-y-1"><span className={lab}>Precio total *</span><input required type="number" step="0.01" data-testid="pkg-price" className={field} value={pk.price} onChange={e => setPk({ ...pk, price: e.target.value })} /></label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-luxe-200"><input type="checkbox" checked={pk.payNow} onChange={e => setPk({ ...pk, payNow: e.target.checked })} />Registrar el pago completo ahora (efectivo)</label>
          <button type="submit" data-testid="pkg-save" className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-5 py-2.5 text-xs font-bold text-white"><Plus className="w-4 h-4" />Crear paquete</button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="pending-list">
          <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Saldos pendientes</p>
          {pending.length === 0 && packages.every(p => packageBalance(p, payments) === 0) && <p className="text-xs text-slate-400">Sin saldos pendientes.</p>}
          {pending.map(({ a, bal }) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 p-2.5 text-xs">
              <div><p className="font-bold text-slate-800 dark:text-white">{a.clientName}</p><p className="text-slate-500">{a.start.slice(0, 10)} · {a.serviceName}</p></div>
              <div className="flex items-center gap-2"><span className="font-bold text-red-600">{money(bal)}</span><button type="button" onClick={() => setPf({ ...blank, clientName: a.clientName, patientId: a.patientId || '', concept: a.serviceName, amount: String(bal), appointmentId: a.id })} className="rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-white">Cobrar</button></div>
            </div>
          ))}
          {packages.filter(p => packageBalance(p, payments) > 0).map(p => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 p-2.5 text-xs">
              <div><p className="font-bold text-slate-800 dark:text-white">{p.clientName}</p><p className="text-slate-500">{p.name}</p></div>
              <div className="flex items-center gap-2"><span className="font-bold text-red-600">{money(packageBalance(p, payments))}</span><button type="button" onClick={() => setPf({ ...blank, clientName: p.clientName, patientId: p.patientId || '', concept: p.name, amount: String(packageBalance(p, payments)), packageId: p.id })} className="rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-white">Cobrar</button></div>
            </div>
          ))}
        </div>

        <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="packages-list">
          <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Paquetes activos</p>
          {packages.length === 0 && <p className="text-xs text-slate-400">Aún no hay paquetes.</p>}
          {packages.map(p => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 p-2.5 text-xs">
              <div><p className="font-bold text-slate-800 dark:text-white">{p.clientName} · {p.name}</p><p className="text-slate-500" data-testid="pkg-usage">{p.sessionsUsed} de {p.sessionsTotal} sesiones usadas</p></div>
              <div className="flex gap-1.5">
                <button type="button" data-testid="pkg-use" disabled={p.sessionsUsed >= p.sessionsTotal} onClick={() => setPackages(prev => prev.map(x => x.id === p.id ? { ...x, sessionsUsed: x.sessionsUsed + 1 } : x))} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white disabled:opacity-40">Usar sesión</button>
                <button type="button" onClick={() => { if (window.confirm('¿Eliminar paquete?')) setPackages(prev => prev.filter(x => x.id !== p.id)); }} className="text-red-500"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="payments-list">
        <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Historial de pagos</p>
        {payments.length === 0 && <p className="text-xs text-slate-400">Sin pagos registrados.</p>}
        {payments.slice(0, 50).map(p => (
          <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 p-2.5 text-xs">
            <div><p className="font-bold text-slate-800 dark:text-white">{p.clientName} · {p.concept}</p><p className="text-slate-500">{p.date} · {p.method}</p></div>
            <div className="flex items-center gap-2"><span className="font-bold text-emerald-600">{money(p.amount)}</span>
              <button type="button" data-testid="receipt-btn" onClick={() => receipt(p)} className="rounded-lg border border-slate-300 px-2 py-1 text-slate-600" title="Recibo PDF"><FileText className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => { if (window.confirm('¿Eliminar este pago?')) setPayments(prev => prev.filter(x => x.id !== p.id)); }} className="text-red-500"><Trash2 className="w-3.5 h-3.5" /></button></div>
          </div>
        ))}
      </div>
    </div>
  );
}
