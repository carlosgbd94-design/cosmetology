import React, { startTransition, useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface PillItem { id: string; label: React.ReactNode; title?: string; testid?: string; }

/**
 * Selector tipo píldora de cristal (estilo One UI) con indicador dorado que se desliza.
 * El indicador se mueve solo con transform + width (propiedades baratas), se mide una vez por cambio
 * y se vuelve a medir con ResizeObserver; sin dependencias ni librerías de animación.
 */
export function GlassPillTabs({ items, value, onChange, variant = 'inline', className = '', ariaLabel }: {
  items: PillItem[]; value: string; onChange: (id: string) => void;
  variant?: 'inline' | 'dock'; className?: string; ariaLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);
  // Valor optimista: el indicador arranca en el mismo frame del toque; el cambio de contenido (pesado) se
  // renderiza como transición interrumpible para no congelar la animación.
  const [local, setLocal] = useState(value);
  React.useEffect(() => setLocal(value), [value]);

  const measure = useCallback((center: boolean) => {
    const box = ref.current; if (!box) return;
    const el = box.querySelector<HTMLElement>('[data-active="true"]'); if (!el) return;
    setInd(p => (p && p.x === el.offsetLeft && p.w === el.offsetWidth) ? p : { x: el.offsetLeft, w: el.offsetWidth });
    if (center && box.scrollWidth > box.clientWidth + 2) {
      box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
    }
  }, []);

  useLayoutEffect(() => { measure(true); }, [local, items.length, measure]);
  useLayoutEffect(() => {
    const box = ref.current; if (!box) return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(box);
    const t = requestAnimationFrame(() => setReady(true)); // evita animar la posición inicial
    return () => { ro.disconnect(); cancelAnimationFrame(t); };
  }, [measure]);

  return (
    <div ref={ref} role="tablist" aria-label={ariaLabel} className={`pill-tabs pill-${variant} ${className}`}>
      {ind && <span aria-hidden className={`pill-ind ${ready ? 'pill-ind-anim' : ''}`} style={{ transform: `translate3d(${ind.x}px,0,0)`, width: ind.w }} />}
      {items.map(it => (
        <button key={it.id} type="button" role="tab" aria-selected={local === it.id} title={it.title}
          data-testid={it.testid} data-active={local === it.id} onClick={() => { setLocal(it.id); startTransition(() => onChange(it.id)); }} className="pill-btn">
          {it.label}
        </button>
      ))}
    </div>
  );
}
