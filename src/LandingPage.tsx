import { PlansPanel } from './PlansPanel';
import { LegalLinks } from './LegalPages';
import { CalendarDays, ClipboardList, CreditCard, FileHeart, Link2, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';

// Landing de ventas pública (se abre con ?landing). Solo muestra datos REALES de la app. Rellena LANDING_CONFIG
// con tus datos reales (precio, promoción, testimonios autorizados, WhatsApp de contacto): lo que dejes vacío
// simplemente no aparece. No se incluyen precios, pruebas gratis ni testimonios inventados.
export const LANDING_CONFIG = {
  brand: 'Skinara',
  price: '' as string,            // p. ej. '$297 MXN / mes' (vacío = no se muestra la sección de precio)
  priceNote: '' as string,        // p. ej. 'Licencia por dispositivo, hasta 3 dispositivos'
  promo: '' as string,            // p. ej. 'Precio de lanzamiento hasta el 31 de enero'
  whatsapp: '' as string,         // 10 dígitos o formato internacional; vacío = sin botón de contacto
  testimonials: [] as { quote: string; name: string; role: string }[] // solo testimonios reales y autorizados
};

const FEATURES = [
  { icon: Sparkles, title: 'Constructor de rutinas visual', text: 'Arrastra productos de tu catálogo a la rutina de día y de noche, reordena los pasos y guarda plantillas por tipo de piel y objetivo.' },
  { icon: Smartphone, title: 'Portal para tu clienta', text: 'Un enlace único con su rutina AM/PM en el celular, sin instalar nada. Ella marca sus pasos y tú ves su apego.' },
  { icon: FileHeart, title: 'Historia clínica por enlace', text: 'Tu clienta la llena antes de la cita desde su celular, sin crear cuenta; tú la cargas en la ficha con un clic. Sus respuestas viajan cifradas.' },
  { icon: ShieldCheck, title: 'Alertas de seguridad', text: 'Aviso cuando un producto contiene un ingrediente al que la clienta refiere alergia, y alertas de incompatibilidad entre activos.' },
  { icon: CalendarDays, title: 'Agenda y reservas en línea', text: 'Calendario semanal, servicios y horarios; tus clientas agendan solas desde un enlace y los horarios ocupados se bloquean.' },
  { icon: CreditCard, title: 'Pagos, paquetes y recibos', text: 'Cobros por sesión o paquete, saldos pendientes y recibos en PDF con tu logo.' },
  { icon: ClipboardList, title: 'Ficha clínica y evidencias', text: 'Valoración con mapa facial, consentimiento con firma, antes/después y visor de fotos con anotaciones. Todo en PDF.' },
  { icon: Link2, title: 'Atlas y material educativo', text: 'Biotipos, Fitzpatrick, estados cutáneos, pirámide de skincare, activos e infografías imprimibles para tus asesorías.' }
];

const FAQ = [
  { q: '¿Necesito instalar algo?', a: 'No. Funciona desde el navegador de tu computadora, tablet o celular. Tus clientas tampoco instalan nada: reciben un enlace.' },
  { q: '¿Mis datos y los de mis clientas están seguros?', a: 'Los datos personales de pacientes se guardan cifrados y la historia clínica que envía tu clienta por enlace viaja cifrada. Además tienes respaldos manuales y automáticos.' },
  { q: '¿En cuántos dispositivos puedo usarla?', a: 'Depende del plan: Esencial 1 dispositivo, Pro 3 y Clínica 6. Tus datos se sincronizan entre ellos.' },
  { q: '¿Puedo usar mis propios productos?', a: 'Sí. Las rutinas se arman con tu propio catálogo de productos, activos y precios.' },
  { q: '¿Mis asistentes pueden usarla?', a: 'Sí. Puedes crear asistentes con PIN y elegir qué módulos ven en el dispositivo de cabina.' }
];

const waUrl = (phone: string, text: string) => {
  const d = phone.replace(/\D/g, ''); const to = d.length === 10 ? `52${d}` : d;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
};

export function LandingPage() {
  const c = LANDING_CONFIG;
  const appUrl = `${window.location.origin}${import.meta.env.BASE_URL || '/'}`;
  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 via-white to-white text-slate-800">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <p className="font-outfit text-lg font-bold text-amber-700">{c.brand}</p>
        <a href={appUrl} className="rounded-xl border border-amber-400 px-4 py-2 text-sm font-bold text-amber-700">Iniciar sesión</a>
      </header>

      <section className="mx-auto max-w-3xl px-5 py-12 text-center space-y-5" data-testid="landing-hero">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Software para cosmetólogas</p>
        <h1 className="font-outfit text-4xl font-bold leading-tight md:text-5xl">Tus rutinas merecen verse tan bien como funcionan</h1>
        <p className="text-lg text-slate-600">Convierte la rutina que hoy mandas por chat en un plan visual que tu clienta sí sigue, y administra tu cabina —fichas, agenda y pagos— sin cambiar de aplicación.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <a href={appUrl} className="rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 px-7 py-3 font-bold text-white shadow-md">Probar 7 días gratis</a>
          {c.whatsapp && <a href={waUrl(c.whatsapp, `Hola, quiero información de ${c.brand}`)} target="_blank" rel="noopener noreferrer" className="rounded-2xl border border-emerald-600 px-7 py-3 font-bold text-emerald-700">Escríbenos por WhatsApp</a>}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-10" id="funciones">
        <h2 className="mb-8 text-center font-outfit text-2xl font-bold">Todo tu trabajo en tres momentos: diseña, acompaña, administra</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(f => (
            <div key={f.title} className="space-y-2 rounded-3xl border border-amber-100 bg-white p-5 shadow-sm" data-testid="landing-feature">
              <f.icon className="h-6 w-6 text-amber-600" />
              <p className="font-outfit font-bold">{f.title}</p>
              <p className="text-sm text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {c.testimonials.length > 0 && (
        <section className="mx-auto max-w-4xl px-5 py-10 space-y-4" data-testid="landing-testimonials">
          <h2 className="text-center font-outfit text-2xl font-bold">Lo que dicen cosmetólogas que la usan</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{c.testimonials.map(t => <figure key={t.name} className="rounded-3xl bg-white p-5 shadow-sm border border-amber-100"><blockquote className="text-slate-700">“{t.quote}”</blockquote><figcaption className="mt-2 text-sm font-bold">{t.name} <span className="font-normal text-slate-500">· {t.role}</span></figcaption></figure>)}</div>
        </section>
      )}

      <section className="mx-auto max-w-5xl px-5 py-10 space-y-5" id="precios" data-testid="landing-price">
        <h2 className="text-center font-outfit text-2xl font-bold">Planes simples, sin letra chiquita</h2>
        {c.promo && <p className="text-center"><span className="rounded-full bg-amber-100 px-4 py-1 text-xs font-bold text-amber-700">{c.promo}</span></p>}
        <PlansPanel />
        <div className="text-center"><a href={appUrl} className="inline-block rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 px-7 py-3 font-bold text-white">Empezar mi prueba gratis</a></div>
      </section>

      <section className="mx-auto max-w-2xl px-5 py-10 space-y-3">
        <h2 className="text-center font-outfit text-2xl font-bold">Preguntas frecuentes</h2>
        {FAQ.map(f => (
          <details key={f.q} className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="landing-faq">
            <summary className="cursor-pointer font-bold">{f.q}</summary>
            <p className="pt-2 text-sm text-slate-600">{f.a}</p>
          </details>
        ))}
      </section>

      <footer className="px-5 py-10 text-center text-xs text-slate-400">© {new Date().getFullYear()} {c.brand}. Hecho para cosmetólogas de México y Latinoamérica.<br /><LegalLinks className="mt-2 inline-block" /></footer>
    </div>
  );
}
