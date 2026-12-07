import type { ReactNode } from 'react';

// Páginas legales públicas (se abren con ?legal=terminos | privacidad | reembolsos, sin iniciar sesión).
// Textos base en lenguaje claro para México. Conviene que un contador o abogado los revise antes de vender a gran escala.
// Completa LEGAL_CONFIG: lo que dejes vacío simplemente no aparece.
export const LEGAL_CONFIG = {
  brand: 'Skinara',
  contactEmail: '' as string,   // correo donde SÍ recibes mensajes (p. ej. hola@getskinara.com con reenvío de correo)
  whatsapp: '' as string,       // opcional: 10 dígitos
  responsable: '' as string,    // nombre o razón social del responsable de los datos (aviso de privacidad)
  domicilio: '' as string,      // domicilio para el aviso de privacidad (LFPDPPP)
  updated: '6 de diciembre de 2026'
};

export type LegalPageId = 'terminos' | 'privacidad' | 'reembolsos';
export const LEGAL_PAGES: { id: LegalPageId; label: string }[] = [
  { id: 'terminos', label: 'Términos de uso' },
  { id: 'privacidad', label: 'Aviso de privacidad' },
  { id: 'reembolsos', label: 'Reembolsos y cancelación' }
];

export function legalHref(id: LegalPageId): string {
  return `${window.location.origin}${import.meta.env.BASE_URL || '/'}?legal=${id}`;
}

const H = ({ children }: { children: ReactNode }) => <h2 className="mt-8 mb-2 font-outfit text-xl font-bold text-slate-900">{children}</h2>;
const P = ({ children }: { children: ReactNode }) => <p className="mb-3 leading-relaxed text-slate-700">{children}</p>;
const L = ({ items }: { items: ReactNode[] }) => <ul className="mb-3 list-disc space-y-1.5 pl-6 text-slate-700">{items.map((t, i) => <li key={i} className="leading-relaxed">{t}</li>)}</ul>;

function Contact() {
  const c = LEGAL_CONFIG;
  if (!c.contactEmail && !c.whatsapp) return <P>Escríbenos desde la propia aplicación o por los canales de contacto publicados en nuestra página.</P>;
  return <P>Escríbenos{c.contactEmail && <> a <a className="text-amber-700 underline" href={`mailto:${c.contactEmail}`}>{c.contactEmail}</a></>}{c.contactEmail && c.whatsapp && ' o '}{c.whatsapp && <>por WhatsApp al {c.whatsapp}</>}.</P>;
}

function Terminos() {
  const b = LEGAL_CONFIG.brand;
  return (<>
    <P>Estos términos regulan el uso de {b}, un software en línea para cosmetólogas y cabinas de estética (en adelante, “el Servicio”). Al crear tu cuenta o usar el Servicio aceptas estas condiciones.</P>
    <H>1. Qué es {b}</H>
    <P>{b} te permite administrar fichas de clientas, rutinas, agenda, pagos y materiales de tu cabina desde el navegador. Es una herramienta de administración: no ofrece diagnósticos ni consejo médico, y las decisiones sobre tratamientos y productos son siempre tuyas como profesional.</P>
    <H>2. Tu cuenta</H>
    <L items={[
      'Entras con tu correo electrónico y un código de un solo uso. Eres responsable de mantener acceso a ese correo y de lo que ocurra en tu cuenta.',
      'Cada plan permite un número máximo de dispositivos (Esencial: 1, Pro: 3, Clínica: 6). No debes compartir tu cuenta con personas fuera de tu cabina.',
      'Debes ser mayor de edad y dar información verdadera.'
    ]} />
    <H>3. Prueba gratuita y planes</H>
    <L items={[
      'Al crear tu cuenta recibes 7 días de prueba con todas las funciones, sin tarjeta. Hay una prueba por persona/dispositivo.',
      'Los planes Esencial, Pro y Clínica se cobran en pesos mexicanos (MXN), con IVA incluido. Puedes pagar mes a mes (suscripción que se renueva sola) o por adelantado 3, 6 o 12 meses con descuento (pago único, sin renovación automática).',
      'Los pagos los procesa Stripe. Nosotros no vemos ni guardamos el número de tu tarjeta.',
      'Podemos cambiar precios y funciones por plan; los cambios no afectan el periodo que ya pagaste.'
    ]} />
    <H>4. Cuando termina tu prueba o tu plan</H>
    <P>Si no eliges un plan, o tu plan vence, tu cuenta pasa a <b>solo lectura</b> durante 30 días: puedes ver y exportar tus datos, pero no editarlos. Tus datos no se borran de golpe. Después de ese periodo el acceso queda bloqueado hasta que contrates un plan; si necesitas tus datos en ese momento, contáctanos.</P>
    <H>5. Uso aceptable</H>
    <L items={[
      'No uses el Servicio para fines ilegales, ni para almacenar información de personas sin su consentimiento.',
      'No intentes acceder a cuentas de otras personas, vulnerar la seguridad ni sobrecargar el Servicio.',
      'No revendas ni copies el Servicio sin autorización.'
    ]} />
    <H>6. Tus datos y los de tus clientas</H>
    <P>Tú eres la responsable de los datos personales y de salud de tus clientas que registras en {b}: debes contar con su consentimiento y con tu propio aviso de privacidad hacia ellas. Nosotros tratamos esos datos únicamente para prestarte el Servicio, según nuestro <a className="text-amber-700 underline" href={legalHref('privacidad')}>Aviso de privacidad</a>. Los datos siguen siendo tuyos.</P>
    <H>7. Disponibilidad y respaldos</H>
    <P>Hacemos lo posible por mantener el Servicio disponible, pero puede haber interrupciones por mantenimiento o por causas ajenas a nosotros (internet, proveedores). Te recomendamos usar los respaldos de la aplicación para conservar copia de tu información.</P>
    <H>8. Limitación de responsabilidad</H>
    <P>El Servicio se ofrece “tal cual”. En la medida que permita la ley, no somos responsables de daños indirectos ni de pérdidas de ingresos, y nuestra responsabilidad total frente a ti se limita a lo que pagaste por el Servicio en los 3 meses anteriores al reclamo.</P>
    <H>9. Cancelación</H>
    <P>Puedes cancelar cuando quieras desde “Administrar pagos”. Consulta la política de <a className="text-amber-700 underline" href={legalHref('reembolsos')}>reembolsos y cancelación</a>. Podemos suspender cuentas que incumplan estos términos.</P>
    <H>10. Cambios y ley aplicable</H>
    <P>Podemos actualizar estos términos; si el cambio es importante te avisaremos en la aplicación o por correo. Estos términos se rigen por las leyes de los Estados Unidos Mexicanos; para cualquier controversia, las partes se someten a los tribunales competentes de México.</P>
    <H>11. Contacto</H>
    <Contact />
  </>);
}

function Privacidad() {
  const c = LEGAL_CONFIG; const b = c.brand;
  return (<>
    <P><b>Responsable:</b> {c.responsable || b}{c.domicilio ? `, con domicilio en ${c.domicilio}` : ''}. Este aviso explica cómo tratamos los datos personales de quienes usan {b} (tú, la profesional) conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.</P>
    <H>1. Datos que recabamos</H>
    <L items={[
      <><b>De tu cuenta:</b> correo electrónico, plan contratado, fechas de prueba y de pago, y datos técnicos mínimos (identificador del dispositivo, para aplicar el límite de dispositivos).</>,
      <><b>De tus pagos:</b> los procesa Stripe. Nosotros solo recibimos el estado del pago y un identificador de cliente; <u>no vemos tu tarjeta</u>.</>,
      <><b>Lo que tú registras en la aplicación</b> (fichas, historias clínicas, fotos, agenda, productos, pagos de tus clientas). Son datos de <b>tus clientas</b>: tú decides qué capturas y eres responsable de contar con su consentimiento. Los datos personales de pacientes se guardan cifrados.</>
    ]} />
    <H>2. Para qué los usamos</H>
    <L items={[
      'Crear y mantener tu cuenta, enviarte tu código de acceso y avisos del servicio (vencimiento, cobros).',
      'Prestar el Servicio: guardar y sincronizar tu información entre tus dispositivos y enviar recordatorios de cita por correo cuando tú los activas.',
      'Cobrar tu plan y prevenir fraude o abuso.'
    ]} />
    <P>No vendemos tus datos, ni los de tus clientas, ni los usamos para publicidad de terceros. No los revisamos salvo para darte soporte que tú solicites o por obligación legal.</P>
    <H>3. Con quién los compartimos</H>
    <P>Solo con proveedores que hacen posible el Servicio, bajo sus propias medidas de seguridad:</P>
    <L items={[
      'Stripe (cobros) y PayPal (licencias anteriores).',
      'Cloudflare (servidor del Servicio y dominio), Turso (base de datos) y GitHub Pages (alojamiento de la página).',
      'Resend (envío de correos de acceso y recordatorios).'
    ]} />
    <P>Algunos de estos proveedores procesan datos fuera de México. Al usar el Servicio aceptas esas transferencias, necesarias para operarlo.</P>
    <H>4. Tus derechos (ARCO)</H>
    <P>Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso, y revocar tu consentimiento, solicitándolo por los medios de contacto de abajo. Responderemos en un plazo razonable conforme a la ley. También puedes <b>exportar tus datos</b> desde la aplicación y pedir la eliminación de tu cuenta.</P>
    <H>5. Conservación y seguridad</H>
    <P>Conservamos tu información mientras tu cuenta exista y por el tiempo que la ley requiera. Usamos cifrado en tránsito y medidas técnicas razonables; ningún sistema es infalible, por eso te recomendamos mantener respaldos propios.</P>
    <H>6. Datos de tus clientas</H>
    <P>Si eres cosmetóloga, tú eres quien decide el tratamiento de los datos de tus clientas; {b} actúa por cuenta tuya como proveedor de la herramienta. Te recomendamos tener tu propio aviso de privacidad y obtener consentimiento para datos de salud y fotografías.</P>
    <H>7. Cambios a este aviso</H>
    <P>Si cambia, publicaremos la nueva versión aquí con su fecha. Última actualización: {c.updated}.</P>
    <H>8. Contacto</H>
    <Contact />
  </>);
}

function Reembolsos() {
  return (<>
    <H>Cancelar tu suscripción</H>
    <L items={[
      'Puedes cancelar cuando quieras desde la aplicación, en “Administrar pagos”. No hay penalización.',
      'Al cancelar, conservas tu acceso hasta el final del periodo ya pagado y no se te vuelve a cobrar.',
      'Si no cancelas, la suscripción mensual se renueva sola cada mes.'
    ]} />
    <H>Reembolsos</H>
    <L items={[
      <><b>Primer pago:</b> si no te convence, pide el reembolso completo dentro de los <b>7 días naturales</b> posteriores al cobro. Te lo devolvemos al mismo método de pago.</>,
      <><b>Pagos posteriores y renovaciones:</b> no son reembolsables, salvo que haya un cobro duplicado o por error nuestro, que corregimos.</>,
      <><b>Prepagos de 3, 6 o 12 meses:</b> aplica el reembolso completo del primer pago dentro de 7 días; después no hay reembolsos parciales por meses no usados, pero puedes seguir usando el plan hasta que termine.</>,
      <>Los pagos por OXXO se reembolsan por transferencia bancaria; puede tardar algunos días hábiles.</>
    ]} />
    <P>Los reembolsos con tarjeta pueden tardar varios días hábiles en reflejarse, según tu banco. Los 7 días de prueba gratuita existen justamente para que pruebes sin pagar antes de decidir.</P>
    <H>Si tu cuenta pasa a solo lectura</H>
    <P>Si tu plan vence y no lo renuevas, tus datos no se borran: puedes verlos y exportarlos durante 30 días, y reactivar tu plan cuando quieras.</P>
    <H>¿Necesitas ayuda?</H>
    <Contact />
  </>);
}

export function LegalPage({ page }: { page: string }) {
  const id = (LEGAL_PAGES.find(p => p.id === page)?.id || 'terminos') as LegalPageId;
  const current = LEGAL_PAGES.find(p => p.id === id)!;
  const appUrl = `${window.location.origin}${import.meta.env.BASE_URL || '/'}`;
  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 via-white to-white text-slate-800">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <a href={appUrl} className="font-outfit text-lg font-bold text-amber-700">{LEGAL_CONFIG.brand}</a>
        <a href={appUrl} className="rounded-xl border border-amber-400 px-4 py-2 text-sm font-bold text-amber-700">Ir a la aplicación</a>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-16" data-testid={`legal-${id}`}>
        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Documentos legales">
          {LEGAL_PAGES.map(p => (
            <a key={p.id} href={legalHref(p.id)} aria-current={p.id === id ? 'page' : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold ${p.id === id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400'}`}>{p.label}</a>
          ))}
        </nav>
        <h1 className="font-outfit text-3xl font-bold">{current.label}</h1>
        <p className="mb-4 mt-1 text-xs text-slate-400">Última actualización: {LEGAL_CONFIG.updated}</p>
        {id === 'terminos' ? <Terminos /> : id === 'privacidad' ? <Privacidad /> : <Reembolsos />}
      </main>
    </div>
  );
}

// Enlaces cortos para pies de página (login, planes, landing)
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <span className={className}>
      {LEGAL_PAGES.map((p, i) => (
        <span key={p.id}>{i > 0 && ' · '}<a href={legalHref(p.id)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:opacity-80">{p.label}</a></span>
      ))}
    </span>
  );
}
