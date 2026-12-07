import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { PLANS, PERIODS, totalFor, perMonth, fmtMXN, type PlanId } from './plans';
import { LegalLinks } from './LegalPages';

// Selector de planes (modal de la app y landing). El cobro en línea llega con Stripe: mientras tanto,
// `onChoose` decide qué pasa (p. ej. abrir WhatsApp). Sin `onChoose`, la tarjeta es solo informativa.
export function PlansPanel({ highlight, currentPlan, onChoose, busy }: {
  highlight?: PlanId; currentPlan?: PlanId; busy?: boolean;
  onChoose?: (plan: PlanId, months: number, total: number) => void;
}) {
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(12);
  const period = PERIODS.find(p => p.months === months)!;
  return (
    <div className="space-y-5 text-slate-800" data-testid="plans-panel">
      <div className="flex flex-wrap justify-center gap-1.5" role="tablist" aria-label="Periodo de pago">
        {PERIODS.map(p => (
          <button key={p.months} type="button" role="tab" aria-selected={p.months === months} data-testid={`period-${p.months}`} onClick={() => setMonths(p.months)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all ${p.months === months ? 'bg-slate-900 text-white border-slate-900' : 'bg-white/60 text-slate-600 border-slate-200 hover:border-amber-400'}`}>
            {p.label}{p.discount > 0 && <span className={`ml-1.5 text-[10px] font-extrabold ${p.months === months ? 'text-emerald-300' : 'text-emerald-600'}`}>-{Math.round(p.discount * 100)}%</span>}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PLANS.map(pl => {
          const total = totalFor(pl, period);
          const isCur = currentPlan === pl.id;
          return (
            <div key={pl.id} data-testid={`plan-${pl.id}`} className={`relative rounded-3xl p-5 flex flex-col gap-3 border ${pl.recommended || highlight === pl.id ? 'border-amber-400 shadow-lg bg-white/90' : 'border-slate-200/70 bg-white/70'}`}>
              {pl.recommended && <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 chip text-[10px] inline-flex items-center gap-1"><Sparkles className="w-3 h-3" /> Recomendado</span>}
              <div>
                <p className="font-outfit text-lg font-bold">{pl.name}</p>
                <p className="text-xs text-slate-500">{pl.tagline}</p>
              </div>
              <div>
                <p className="font-outfit text-3xl font-bold">{fmtMXN(perMonth(pl, period))}<span className="text-sm font-medium text-slate-500"> /mes</span></p>
                <p className="text-[11px] text-slate-500">{months === 1 ? 'Se cobra cada mes' : `Pago único de ${fmtMXN(total)} por ${months} meses`} · MXN, IVA incluido</p>
              </div>
              <ul className="space-y-1.5 text-[13px] text-slate-600 flex-1">
                {pl.highlights.map(h => <li key={h} className="flex gap-2"><Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" /><span>{h}</span></li>)}
              </ul>
              {onChoose ? (
                <button type="button" disabled={isCur || busy} onClick={() => onChoose(pl.id, months, total)} className="w-full py-2.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:brightness-125 disabled:opacity-50">
                  {isCur ? 'Tu plan actual' : busy ? 'Abriendo pago...' : `Elegir ${pl.name}`}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-center text-slate-500">Prueba gratis 7 días con todo incluido, sin tarjeta. Si no eliges un plan, tu cuenta pasa a solo lectura 30 días: puedes ver y exportar tus datos, nunca se borran de golpe.</p>
      <p className="text-[11px] text-center text-slate-500">Al contratar aceptas los <LegalLinks /></p>
    </div>
  );
}
