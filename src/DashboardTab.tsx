import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Cake, Users, Wallet, Inbox } from 'lucide-react';
import { ACTIVE_STATUSES, Appointment, LS, Payment, STATUS_LABEL, Service, money, parseLocal, toDateKey } from './agenda';
import { apptBalance } from './FinanceTab';
import { fetchPublicResponses } from './publicLinks';
import { RoutineAdherenceCard } from './AdherenceCard';
import type { ClientRef } from './AgendaTab';
import type { Product } from './types';

// Tablero del día: todo lo que importa hoy en una sola pantalla.
export function DashboardTab({ clients, appointments, services, payments, products, newClientsThisMonth, hideMoney = false, onGo }: {
  clients: ClientRef[]; appointments: Appointment[]; services: Service[]; payments: Payment[]; products: Product[]; newClientsThisMonth: number; hideMoney?: boolean; onGo: (tab: 'agenda' | 'finanzas' | 'inventory') => void;
}) {
  const now = new Date(); const todayKey = toDateKey(now); const monthKey = todayKey.slice(0, 7);
  const [requests, setRequests] = useState(0);
  useEffect(() => { const t = localStorage.getItem(LS.bookingToken); if (t) fetchPublicResponses(t, 'booking').then(r => setRequests(r.length)); }, []);

  const today = appointments.filter(a => a.start.startsWith(todayKey) && a.status !== 'cancelada').sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = appointments.filter(a => ACTIVE_STATUSES.includes(a.status) && parseLocal(a.start).getTime() >= now.getTime()).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 5);
  const monthIncome = payments.filter(p => p.date.startsWith(monthKey)).reduce((t, p) => t + p.amount, 0);
  const pendingTotal = appointments.filter(a => ['confirmada', 'completada'].includes(a.status) && a.start.slice(0, 10) <= todayKey).reduce((t, a) => t + apptBalance(a, services, payments), 0);
  const lowStock = products.filter(p => typeof p.stockQuantity === 'number' && typeof p.reorderPoint === 'number' && (p.reorderPoint as number) > 0 && (p.stockQuantity as number) <= (p.reorderPoint as number));
  const birthdays = clients.filter(c => { if (!c.dateOfBirth) return false; const [, m, d] = c.dateOfBirth.split('-').map(Number); return m === now.getMonth() + 1 && d === now.getDate(); });
  const needReminder = appointments.filter(a => ACTIVE_STATUSES.includes(a.status) && !a.reminderSentAt && parseLocal(a.start).getTime() > now.getTime() && parseLocal(a.start).getTime() <= now.getTime() + 48 * 3600000);

  // Ingresos de los últimos 6 meses
  const trend = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { label: d.toLocaleDateString('es-MX', { month: 'short' }), total: payments.filter(p => p.date.startsWith(k)).reduce((t, p) => t + p.amount, 0) };
  }), [payments]);
  const max = Math.max(1, ...trend.map(t => t.total));

  const Kpi = ({ icon, label, value, testid }: { icon: React.ReactNode; label: string; value: string; testid: string }) => (
    <div className="liquid-glass kpi rounded-2xl p-4 space-y-2"><div className="flex items-center gap-2 text-amber-600/80">{icon}<span className="kpi-label">{label}</span></div><p className="kpi-value text-2xl md:text-[1.7rem]" data-testid={testid}>{value}</p></div>
  );
  return (
    <div className="space-y-6" data-testid="dashboard-tab">
      <div><h2 className="font-outfit text-2xl font-bold text-slate-800 dark:text-white">Tu día completo, en una pantalla</h2><p className="text-xs text-slate-500 dark:text-luxe-300">{now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icon={<CalendarClock className="w-4 h-4" />} label="Citas de hoy" value={String(today.length)} testid="kpi-today" />
        {!hideMoney && <Kpi icon={<Wallet className="w-4 h-4" />} label="Ingresos del mes" value={money(monthIncome)} testid="kpi-income" />}
        <Kpi icon={<Users className="w-4 h-4" />} label="Clientas nuevas (mes)" value={String(newClientsThisMonth)} testid="kpi-new" />
        {!hideMoney && <Kpi icon={<Wallet className="w-4 h-4" />} label="Saldo pendiente" value={money(pendingTotal)} testid="kpi-pending" />}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="today-list">
          <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Agenda de hoy</p>
          {today.length === 0 && <p className="text-xs text-slate-400">No hay citas hoy.</p>}
          {today.map(a => <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-200/60 p-2.5 text-xs"><div><p className="font-bold text-slate-800 dark:text-white">{a.start.slice(11)} · {a.clientName}</p><p className="text-slate-500">{a.serviceName}</p></div><span className="text-[10px] font-bold text-slate-500">{STATUS_LABEL[a.status]}</span></div>)}
          <p className="pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Lo siguiente en tu agenda</p>
          {upcoming.map(a => <p key={a.id} className="text-xs text-slate-600 dark:text-luxe-200">{parseLocal(a.start).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })} {a.start.slice(11)} · {a.clientName}</p>)}
        </div>
        <div className="space-y-4">
          {!hideMoney && <div className="liquid-glass rounded-3xl p-5" data-testid="trend">
            <p className="mb-3 font-outfit text-sm font-bold text-slate-800 dark:text-white">Tendencia de ingresos</p>
            <div className="flex h-28 items-end gap-2">{trend.map(t => <div key={t.label} className="flex h-full flex-1 flex-col items-center gap-1"><div className="flex w-full flex-1 items-end"><div className="bar-grow w-full rounded-t-lg bg-gradient-to-t from-amber-500 to-amber-300" style={{ animationDelay: `${trend.indexOf(t) * 70}ms`, height: `${Math.max(4, (t.total / max) * 100)}%` }} title={money(t.total)} /></div><span className="text-[10px] uppercase text-slate-400">{t.label}</span></div>)}</div>
          </div>}
          <RoutineAdherenceCard clients={clients} />
          <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="todo-list">
            <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Pendientes</p>
            {requests > 0 && <button type="button" onClick={() => onGo('agenda')} className="flex w-full items-center gap-2 rounded-xl bg-amber-50 p-2.5 text-left text-xs font-semibold text-amber-700"><Inbox className="w-4 h-4" />{requests} solicitud(es) de reserva por confirmar</button>}
            {needReminder.length > 0 && <button type="button" onClick={() => onGo('agenda')} className="flex w-full items-center gap-2 rounded-xl bg-blue-50 p-2.5 text-left text-xs font-semibold text-blue-700"><CalendarClock className="w-4 h-4" />{needReminder.length} cita(s) por recordar en 48 h</button>}
            {birthdays.length > 0 && <div className="flex items-center gap-2 rounded-xl bg-pink-50 p-2.5 text-xs font-semibold text-pink-700"><Cake className="w-4 h-4" />Cumple años hoy: {birthdays.map(b => b.name).join(', ')}</div>}
            {!hideMoney && pendingTotal > 0 && <button type="button" onClick={() => onGo('finanzas')} className="flex w-full items-center gap-2 rounded-xl bg-red-50 p-2.5 text-left text-xs font-semibold text-red-700"><Wallet className="w-4 h-4" />Saldos por cobrar: {money(pendingTotal)}</button>}
            {lowStock.length > 0 && <button type="button" onClick={() => onGo('inventory')} className="flex w-full items-center gap-2 rounded-xl bg-orange-50 p-2.5 text-left text-xs font-semibold text-orange-700"><AlertTriangle className="w-4 h-4" />Stock bajo: {lowStock.slice(0, 3).map(p => p.name).join(', ')}{lowStock.length > 3 ? '…' : ''}</button>}
            {requests === 0 && needReminder.length === 0 && birthdays.length === 0 && pendingTotal === 0 && lowStock.length === 0 && <p className="text-xs text-slate-400">Todo al día ✨</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
