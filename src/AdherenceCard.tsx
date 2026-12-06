import { useEffect, useState } from 'react';
import { fetchPublicResponses } from './publicLinks';
import { toDateKey } from './agenda';
import type { ClientRef } from './AgendaTab';

// Resumen de apego a la rutina (últimos 7 días) de cada clienta que usa su portal.
export function RoutineAdherenceCard({ clients }: { clients: ClientRef[] }) {
  const [rows, setRows] = useState<{ key: string; name: string; pct: number; days: number }[] | null>(null);
  useEffect(() => {
    let map: Record<string, string> = {};
    try { map = JSON.parse(localStorage.getItem('dermatique_routine_tokens') || '{}') || {}; } catch (e) { /* vacío */ }
    const since = toDateKey(new Date(Date.now() - 6 * 86400000));
    Promise.all(Object.entries(map).map(async ([key, token]) => {
      const r = (await fetchPublicResponses<{ date: string; amDone: number; amTotal: number; pmDone: number; pmTotal: number }>(token, 'adherence', true)).map(x => x.data).filter(d => d.date >= since);
      const done = r.reduce((t, d) => t + d.amDone + d.pmDone, 0);
      const total = r.reduce((t, d) => t + d.amTotal + d.pmTotal, 0);
      return { key, name: clients.find(c => c.id === key)?.name || key.split('-')[0] || 'Clienta', pct: total ? Math.round((done / total) * 100) : 0, days: r.length };
    })).then(list => setRows(list.filter(x => x.days > 0).sort((a, b) => a.pct - b.pct)));
  }, [clients.length]);
  if (rows === null || rows.length === 0) return null;
  return (
    <div className="liquid-glass rounded-3xl p-5 space-y-2" data-testid="adherence-card">
      <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Apego a la rutina (7 días)</p>
      {rows.map(r => (
        <div key={r.key} className="space-y-1">
          <div className="flex justify-between text-xs"><span className="font-semibold text-slate-700 dark:text-luxe-200">{r.name}</span><span className={r.pct < 50 ? 'font-bold text-red-600' : 'font-bold text-emerald-600'}>{r.pct}%</span></div>
          <div className="h-1.5 rounded-full bg-slate-200"><div className={`h-1.5 rounded-full ${r.pct < 50 ? 'bg-red-400' : 'bg-emerald-500'}`} style={{ width: `${r.pct}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
