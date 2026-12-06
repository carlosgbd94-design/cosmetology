import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Mail } from 'lucide-react';

/** Logotipo oficial de WhatsApp (glifo de teléfono dentro de globo), usa currentColor. */
export function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

/** Botón de WhatsApp con la marca (verde oficial, glifo y etiqueta). */
export function WhatsAppButton({ href, onClick, label = 'WhatsApp', testid }: { href: string; onClick?: () => void; label?: string; testid?: string }) {
  return (
    <a href={href} onClick={onClick} target="_blank" rel="noopener noreferrer" data-testid={testid} className="wa-btn">
      <WhatsAppIcon className="h-4 w-4" /> {label}
    </a>
  );
}

/**
 * Correo sin depender de una app instalada: abre la redacción en Gmail o Outlook web (pestaña nueva),
 * o copia el texto para pegarlo donde sea. "Aplicación de correo" (mailto) queda como última opción.
 */
export function MailMenu({ to, subject, body, onUsed }: { to: string; subject: string; body: string; onUsed?: () => void }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const q = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const gmail = `https://mail.google.com/mail/?${q({ view: 'cm', fs: '1', to, su: subject, body })}`;
  const outlook = `https://outlook.live.com/mail/0/deeplink/compose?${q({ to, subject, body })}`;
  const mailto = `mailto:${to}?${q({ subject, body })}`;
  const used = () => { setOpen(false); onUsed?.(); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Para: ${to}\nAsunto: ${subject}\n\n${body}`); setCopied(true); setTimeout(() => setCopied(false), 1600); onUsed?.(); } catch { /* sin permiso */ }
  };
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={e => { if (!open) setUp(e.currentTarget.getBoundingClientRect().bottom + 190 > window.innerHeight - 96); setOpen(o => !o); }} aria-expanded={open} data-testid="remind-mail" className="mail-btn">
        <Mail className="h-4 w-4" /> Correo <ChevronDown className={`h-3 w-3 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`glass-panel mail-menu ${up ? 'mail-menu-up' : ''}`} role="menu">
          <a role="menuitem" href={gmail} target="_blank" rel="noopener noreferrer" onClick={used}>Abrir en Gmail</a>
          <a role="menuitem" href={outlook} target="_blank" rel="noopener noreferrer" onClick={used}>Abrir en Outlook web</a>
          <button role="menuitem" type="button" onClick={copy}>{copied ? <><Check className="h-3.5 w-3.5" /> Copiado</> : <><Copy className="h-3.5 w-3.5" /> Copiar mensaje</>}</button>
          <a role="menuitem" href={mailto} onClick={used} className="opacity-70">App de correo del equipo</a>
        </div>
      )}
    </div>
  );
}
