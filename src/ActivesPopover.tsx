import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

/**
 * Botón "Ver" que despliega una tarjeta de cristal con la lista completa (activos, etc.).
 * La tarjeta va en un portal con position:fixed, así no la recorta el scroll de la tabla;
 * se coloca junto al botón, se mantiene dentro de la pantalla y se cierra con clic fuera, Esc o scroll.
 */
export function ListPopover({ items, label = 'Ver', title }: { items: string[]; label?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const W = 300, H = Math.min(40 + items.length * 30, 320);
    const left = Math.max(10, Math.min(r.left, window.innerWidth - W - 10));
    const up = r.bottom + H + 12 > window.innerHeight && r.top > H + 12;
    setPos({ left, top: up ? r.top - 8 : r.bottom + 8, up });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: MouseEvent) => {
      if (card.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  if (items.length === 0) return <span className="text-[10px] text-slate-400 italic">—</span>;
  return (
    <>
      <button ref={btn} type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="see-btn" data-open={open}>
        <span className="see-count">{items.length}</span>{label}
        <ChevronDown className="see-chev h-3 w-3" />
      </button>
      {open && pos && createPortal(
        <div ref={card} role="dialog" aria-label={title || 'Detalle'}
          className={`glass-panel pop-card ${pos.up ? 'pop-up' : ''}`}
          style={{ left: pos.left, top: pos.top }}>
          {title && <div className="pop-title">{title}</div>}
          <ul className="pop-list">
            {items.map((it, i) => <li key={i} style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }}><span className="pop-dot" />{it}</li>)}
          </ul>
        </div>, document.body)}
    </>
  );
}
