import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import { ALL_MODULES, AppModule, Assistant, MODULE_LABEL, checkOwnerPin, hasOwnerPin, hashPin, readAssistants, saveAssistants, setOwnerPin } from './assistants';

const field = 'smart-input w-full text-xs py-2 px-3';
const lab = 'text-[10px] font-bold uppercase tracking-wider text-slate-400';

// Panel del dueño: PIN, asistentes y permisos, y entrada al modo asistente de este dispositivo.
export function AssistantsModal({ onClose, onEnter }: { onClose: () => void; onEnter: (a: Assistant) => void }) {
  const [list, setList] = useState<Assistant[]>(readAssistants);
  const [unlocked, setUnlocked] = useState(!hasOwnerPin());
  const [pin, setPin] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState({ name: '', pin: '', modules: ['generator', 'agenda', 'atlas'] as AppModule[], canSeeMoney: false });

  const persist = (next: Assistant[]) => { setList(next); saveAssistants(next); };
  const unlock = async () => { if (await checkOwnerPin(pin)) { setUnlocked(true); setMsg(''); } else setMsg('PIN incorrecto.'); };
  const savePin = async () => { if (!/^\d{4,8}$/.test(newOwnerPin)) { setMsg('El PIN del dueño debe tener de 4 a 8 dígitos.'); return; } await setOwnerPin(newOwnerPin); setNewOwnerPin(''); setMsg('PIN del dueño guardado.'); };
  const addAssistant = async () => {
    if (!draft.name.trim() || !/^\d{4,8}$/.test(draft.pin)) { setMsg('Escribe el nombre y un PIN de 4 a 8 dígitos para la asistente.'); return; }
    persist([...list, { id: `as-${Date.now().toString(36)}`, name: draft.name.trim(), pinHash: await hashPin(draft.pin), modules: draft.modules, canSeeMoney: draft.canSeeMoney }]);
    setDraft({ name: '', pin: '', modules: ['generator', 'agenda', 'atlas'], canSeeMoney: false }); setMsg('Asistente agregada.');
  };
  const toggle = (m: AppModule) => setDraft(d => ({ ...d, modules: d.modules.includes(m) ? d.modules.filter(x => x !== m) : [...d.modules, m] }));

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-luxe-900 p-6 shadow-2xl space-y-4" onClick={e => e.stopPropagation()} data-testid="assistants-modal">
        <div className="flex items-center justify-between"><h3 className="font-outfit text-lg font-bold text-slate-800 dark:text-white">Asistentes y permisos</h3><button type="button" onClick={onClose}><X className="w-5 h-5 text-slate-400" /></button></div>
        <p className="text-[11px] text-slate-500 dark:text-luxe-300">Restringe lo que se ve en este dispositivo cuando una asistente lo usa. Es un control de pantalla (evita errores y accesos casuales); para separar datos de verdad usa otra licencia.</p>

        {!unlocked ? (
          <div className="space-y-2"><label className="block space-y-1"><span className={lab}>PIN del dueño</span><input data-testid="owner-pin-unlock" type="password" inputMode="numeric" className={field} value={pin} onChange={e => setPin(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void unlock(); }} /></label>
            <button type="button" onClick={unlock} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white">Desbloquear</button></div>
        ) : (
          <>
            <div className="space-y-2 rounded-2xl border border-slate-200/60 p-3">
              <p className={lab}>{hasOwnerPin() ? 'Cambiar PIN del dueño' : 'Crear PIN del dueño (obligatorio para usar asistentes)'}</p>
              <div className="flex gap-2"><input data-testid="owner-pin-new" type="password" inputMode="numeric" placeholder="4 a 8 dígitos" className={field} value={newOwnerPin} onChange={e => setNewOwnerPin(e.target.value)} /><button type="button" data-testid="owner-pin-save" onClick={savePin} className="shrink-0 rounded-xl bg-amber-500 px-4 text-xs font-bold text-white">Guardar</button></div>
            </div>

            <div className="space-y-2">
              <p className={lab}>Asistentes ({list.length})</p>
              {list.map(a => (
                <div key={a.id} data-testid="assistant-item" className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 p-2.5 text-xs">
                  <div className="min-w-0"><p className="font-bold text-slate-800 dark:text-white">{a.name}</p><p className="truncate text-slate-500">{a.modules.map(m => MODULE_LABEL[m]).join(', ') || 'Sin módulos'}{a.canSeeMoney ? '' : ' · sin montos'}</p></div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" data-testid="assistant-enter" disabled={!hasOwnerPin()} onClick={() => onEnter(a)} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white disabled:opacity-40">Entrar como ella</button>
                    <button type="button" onClick={() => persist(list.filter(x => x.id !== a.id))} className="text-red-500"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200/60 p-3">
              <p className={lab}>Nueva asistente</p>
              <div className="grid grid-cols-2 gap-3">
                <input data-testid="assistant-name" placeholder="Nombre" className={field} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
                <input data-testid="assistant-pin" type="password" inputMode="numeric" placeholder="PIN (4 a 8 dígitos)" className={field} value={draft.pin} onChange={e => setDraft({ ...draft, pin: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-1.5">{ALL_MODULES.map(m => <label key={m} className="flex items-center gap-2 text-xs"><input type="checkbox" data-testid={`perm-${m}`} checked={draft.modules.includes(m)} onChange={() => toggle(m)} />{MODULE_LABEL[m]}</label>)}</div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.canSeeMoney} onChange={e => setDraft({ ...draft, canSeeMoney: e.target.checked })} />Puede ver ingresos y montos en el tablero</label>
              <button type="button" data-testid="assistant-add" onClick={addAssistant} className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2 text-xs font-bold text-white">Agregar asistente</button>
            </div>
          </>
        )}
        {msg && <p className="text-xs font-semibold text-amber-700" data-testid="assistants-msg">{msg}</p>}
      </div>
    </div>, document.body);
}
