// Planes, precios y qué incluye cada uno. Fuente única para la app, la ventana de planes y la landing.
// Precios en MXN, IVA incluido (confirmar tratamiento fiscal con un contador antes de cobrar).
import { getStoredAccount, type AccountInfo } from './account';

export type PlanId = 'esencial' | 'pro' | 'clinica';
export type Feature = 'agenda' | 'finanzas' | 'dashboard' | 'assistants';

export interface PlanDef {
  id: PlanId;
  name: string;
  tagline: string;
  monthly: number;           // MXN / mes
  devices: number;
  features: Feature[];
  highlights: string[];
  recommended?: boolean;
}

export const PLANS: PlanDef[] = [
  {
    id: 'esencial', name: 'Esencial', tagline: 'Para empezar a trabajar con orden', monthly: 149, devices: 1, features: [],
    highlights: [
      '1 dispositivo', 'Fichas clínicas, expediente, firma y consentimiento', 'Catálogo y constructor de rutinas (arrastrar y soltar)',
      'Rutina en PDF con tu logo', 'Portal de rutina e historia clínica por enlace', 'Atlas dermocosmético y alertas de alergias'
    ]
  },
  {
    id: 'pro', name: 'Pro', tagline: 'Tu cabina completa, con agenda y cobros', monthly: 299, devices: 3, features: ['agenda', 'finanzas', 'dashboard'], recommended: true,
    highlights: [
      'Todo lo de Esencial', '3 dispositivos sincronizados', 'Agenda y reservas en línea', 'Pagos, paquetes y recibos en PDF',
      'Tablero del día', 'Recordatorios por WhatsApp y correo (automáticos: próximamente)'
    ]
  },
  {
    id: 'clinica', name: 'Clínica', tagline: 'Para equipos con asistentes', monthly: 599, devices: 6, features: ['agenda', 'finanzas', 'dashboard', 'assistants'],
    highlights: ['Todo lo de Pro', '6 dispositivos sincronizados', 'Asistentes con PIN y permisos por módulo', 'Soporte prioritario']
  }
];

export interface PeriodDef { months: 1 | 3 | 6 | 12; label: string; discount: number }
export const PERIODS: PeriodDef[] = [
  { months: 1, label: 'Mensual', discount: 0 },
  { months: 3, label: '3 meses', discount: 0.08 },
  { months: 6, label: '6 meses', discount: 0.15 },
  { months: 12, label: '12 meses', discount: 0.22 }
];

export const planById = (id: string): PlanDef => PLANS.find(p => p.id === id) || PLANS[1];

/** Total a pagar por el periodo completo (redondeado a pesos). */
export const totalFor = (plan: PlanDef, period: PeriodDef) => Math.round(plan.monthly * period.months * (1 - period.discount));
/** Equivalente por mes. */
export const perMonth = (plan: PlanDef, period: PeriodDef) => Math.round(totalFor(plan, period) / period.months);
export const fmtMXN = (n: number) => `$${n.toLocaleString('es-MX')}`;

export const FEATURE_MIN_PLAN: Record<Feature, PlanId> = { agenda: 'pro', finanzas: 'pro', dashboard: 'pro', assistants: 'clinica' };
export const FEATURE_LABEL: Record<Feature, string> = {
  agenda: 'Agenda y reservas en línea', finanzas: 'Pagos, paquetes y recibos', dashboard: 'Tablero del día', assistants: 'Asistentes con permisos'
};

/** Plan efectivo. Sin cuenta (clave de licencia anterior o clave maestra) = acceso completo ("legado"). */
export function hasFeature(feature: Feature, account: AccountInfo | null = getStoredAccount()): boolean {
  if (!account) return true;
  return planById(account.plan).features.includes(feature);
}

export const maxDevicesFor = (plan: PlanId) => planById(plan).devices;
