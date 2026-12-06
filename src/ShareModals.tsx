import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Copy, Link2, Loader2, MessageCircle, X } from 'lucide-react';
import { Prescription } from './types';
import { getLayerOrder, parseStringList } from './cosmetologyLogic';
import { markSettingChanged } from './syncedSettings';
import { LS } from './agenda';
import { fetchPublicResponses, markPublicResponseConsumed, newToken, publicUrl, publishPublicLink } from './publicLinks';
import { RoutinePayload, RoutineStepPublic, IntakeAnswers } from './PublicPages';

const Overlay = ({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) =>
  createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-luxe-900 p-6 shadow-2xl space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="font-outfit text-lg font-bold text-slate-800 dark:text-white">{title}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );

function useQr(url: string) {
  const [src, setSrc] = useState('');
  useEffect(() => { if (url) QRCode.toDataURL(url, { margin: 1, width: 220 }).then(setSrc).catch(() => setSrc('')); }, [url]);
  return src;
}

function LinkBox({ url, whatsappText, phone }: { url: string; whatsappText: string; phone?: string }) {
  const qr = useQr(url);
  const [copied, setCopied] = useState(false);
  const digits = (phone || '').replace(/\D/g, '');
  const to = digits.length === 10 ? `52${digits}` : digits;
  const wa = `https://wa.me/${to.length >= 10 ? to : ''}?text=${encodeURIComponent(`${whatsappText} ${url}`)}`;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-2">
        <Link2 className="w-4 h-4 text-amber-500 shrink-0" />
        <input readOnly value={url} data-testid="share-url" className="flex-1 bg-transparent text-[11px] text-slate-600 dark:text-luxe-200 outline-none" onFocus={e => e.currentTarget.select()} />
        <button type="button" onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex items-center gap-1 rounded-lg bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-600"><Copy className="w-3 h-3" />{copied ? 'Copiado' : 'Copiar'}</button>
      </div>
      <div className="flex items-center gap-4">
        {qr && <img src={qr} alt="QR del enlace" className="w-28 h-28 rounded-xl border border-slate-200" />}
        <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white"><MessageCircle className="w-4 h-4" /> Enviar por WhatsApp</a>
      </div>
    </div>
  );
}

// ───────── Enlace de la rutina (portal de la clienta) ─────────
export function buildRoutinePayload(prescriptions: Prescription[], clinic: string, name: string, notes: string, photos: Record<string, string> = {}): RoutinePayload {
  const sorted = [...prescriptions].sort((a, b) => getLayerOrder(a.stepName || a.customProductName || '') - getLayerOrder(b.stepName || b.customProductName || ''));
  const toStep = (p: Prescription): RoutineStepPublic => ({
    phase: p.stepName || 'Paso',
    product: p.customProductName || p.productDetails?.name || 'Producto',
    brand: p.customBrand || p.productDetails?.brandLine || '',
    actives: p.customActiveIngredients || parseStringList(p.productDetails?.activeIngredients).join(', '),
    how: p.dosageInstructions || '',
    freq: p.applicationFrequency || '',
    photo: p.productId ? photos[p.productId] : undefined
  });
  return {
    clinic, name, notes,
    am: sorted.filter(p => p.timeOfDay === 'Dia' || p.timeOfDay === 'Dia y Noche').map(toStep),
    pm: sorted.filter(p => p.timeOfDay === 'Noche' || p.timeOfDay === 'Dia y Noche').map(toStep),
    updatedAt: new Date().toISOString()
  };
}

const ROUTINE_TOKENS = 'dermatique_routine_tokens';
function routineTokenFor(key: string): string {
  let map: Record<string, string> = {};
  try { map = JSON.parse(localStorage.getItem(ROUTINE_TOKENS) || '{}') || {}; } catch (e) { /* vacío */ }
  if (!map[key]) {
    map[key] = newToken();
    try { localStorage.setItem(ROUTINE_TOKENS, JSON.stringify(map)); } catch (e) { /* sin storage */ }
    markSettingChanged('routine_tokens');
  }
  return map[key];
}

export function RoutineShareModal({ onClose, payload, patientKey, phone }: { onClose: () => void; payload: RoutinePayload; patientKey: string; phone?: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [adherence, setAdherence] = useState<{ date: string; amDone: number; amTotal: number; pmDone: number; pmTotal: number }[]>([]);
  // WhatsApp de la clínica: habilita "Pedir de nuevo" (recompra) en cada producto del portal.
  const [clinicPhone, setClinicPhone] = useState(() => localStorage.getItem(LS.clinicProfile) || '');
  useEffect(() => {
    const token = routineTokenFor(patientKey);
    const h = setTimeout(() => {
      publishPublicLink('routine', { ...payload, clinicPhone: clinicPhone.trim() || undefined }, token)
        .then(() => setUrl(publicUrl('routine', token)))
        .catch(e => setError(String(e?.message || e)));
    }, 300);
    return () => clearTimeout(h);
  }, [clinicPhone]);
  useEffect(() => {
    const token = routineTokenFor(patientKey);
    fetchPublicResponses(token, 'adherence', true).then(r => setAdherence(r.map(x => x.data).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)));
  }, []);
  return (
    <Overlay title="Enlace de la rutina para la clienta" onClose={onClose}>
      <p className="text-xs text-slate-500 dark:text-luxe-300">Ella abre su rutina desde el celular, sin instalar nada. Si cambias la rutina y vuelves a abrir este panel, el mismo enlace se actualiza.</p>
      {error ? <p className="text-sm text-red-600">No se pudo publicar: {error}</p> : !url ? <Loader2 className="w-6 h-6 animate-spin text-amber-500" /> : <LinkBox url={url} phone={phone} whatsappText={`Hola ${payload.name}, aquí está tu rutina de cuidado:`} />}
      <label className="block space-y-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">WhatsApp de la clínica (para que pida productos de nuevo)</span>
        <input data-testid="clinic-phone" type="tel" value={clinicPhone} onChange={e => { setClinicPhone(e.target.value); try { localStorage.setItem(LS.clinicProfile, e.target.value); } catch (err) { /* sin storage */ } }} placeholder="10 dígitos" className="smart-input w-full text-xs py-2 px-3" />
      </label>
      {adherence.length > 0 && (
        <div className="space-y-1" data-testid="adherence-list">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Apego de los últimos días</p>
          {adherence.map(a => <p key={a.date} className="text-xs text-slate-600 dark:text-luxe-200">{a.date}: día {a.amDone}/{a.amTotal} · noche {a.pmDone}/{a.pmTotal}</p>)}
        </div>
      )}
    </Overlay>
  );
}

// ───────── Historia clínica por enlace ─────────
const INTAKE_TOKEN = 'dermatique_intake_token';
export function IntakeLinkModal({ onClose, clinic, onLoad }: { onClose: () => void; clinic: string; onLoad: (a: IntakeAnswers) => void }) {
  const [token, setToken] = useState('');
  const [url, setUrl] = useState('');
  const [items, setItems] = useState<{ id: string; data: IntakeAnswers; createdAt: string }[]>([]);
  const [error, setError] = useState('');

  const refresh = async (t: string) => setItems(await fetchPublicResponses<IntakeAnswers>(t, 'intake'));
  const start = async (rotate: boolean) => {
    try {
      let t = localStorage.getItem(INTAKE_TOKEN) || '';
      if (!t || rotate) { t = newToken(); localStorage.setItem(INTAKE_TOKEN, t); }
      await publishPublicLink('intake', { clinic }, t);
      setToken(t); setUrl(publicUrl('intake', t));
      await refresh(t);
    } catch (e: any) { setError(String(e?.message || e)); }
  };
  useEffect(() => { void start(false); }, []);

  return (
    <Overlay title="Historia clínica por enlace" onClose={onClose}>
      <p className="text-xs text-slate-500 dark:text-luxe-300">Envía este enlace antes de la cita. La clienta responde desde su celular (sin crear cuenta) y aquí recibes sus respuestas para cargarlas en la ficha.</p>
      {error ? <p className="text-sm text-red-600">No se pudo publicar: {error}</p> : !url ? <Loader2 className="w-6 h-6 animate-spin text-amber-500" /> : <LinkBox url={url} whatsappText="Hola, para tu cita te pido llenar tu historia clínica desde tu celular:" />}
      <div className="space-y-2 border-t border-slate-200/30 pt-3">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Respuestas recibidas ({items.length})</p>
          <button type="button" onClick={() => token && refresh(token)} className="text-[11px] font-bold text-amber-600 underline">Actualizar</button>
        </div>
        {items.length === 0 && <p className="text-xs text-slate-400">Aún no hay respuestas nuevas.</p>}
        {items.map(it => (
          <div key={it.id} data-testid="intake-item" className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-2.5">
            <div className="min-w-0"><p className="truncate text-xs font-bold text-slate-800 dark:text-white">{it.data.firstName} {it.data.lastName}</p><p className="text-[10px] text-slate-400">{new Date(it.createdAt).toLocaleString('es-MX')}</p></div>
            <button type="button" onClick={async () => { onLoad(it.data); await markPublicResponseConsumed(it.id); setItems(prev => prev.filter(x => x.id !== it.id)); onClose(); }} className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white">Cargar en ficha</button>
          </div>
        ))}
        <button type="button" onClick={() => { if (window.confirm('El enlace anterior dejará de funcionar. ¿Generar uno nuevo?')) void start(true); }} className="text-[11px] text-slate-400 underline">Generar enlace nuevo</button>
      </div>
    </Overlay>
  );
}
