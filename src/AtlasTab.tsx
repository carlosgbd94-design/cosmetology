import { useMemo, useState } from 'react';
import { Printer, Search } from 'lucide-react';

// Atlas dermocosmético: herramientas visuales de apoyo para las asesorías. Es material educativo de
// referencia (no sustituye la valoración clínica ni el criterio profesional).

const BIOTYPES = [
  { name: 'Eudérmica (normal)', color: '#F6D7B8', traits: 'Poro fino, textura uniforme, sin brillo excesivo ni descamación.', care: 'Mantener: limpieza suave, hidratación ligera y fotoprotección diaria.' },
  { name: 'Grasa', color: '#F3C98B', traits: 'Brillo marcado, poros dilatados, tendencia a comedones y acné.', care: 'Geles/espumas suaves, activos reguladores (niacinamida, BHA), hidratante oil-free. Evitar sobre-limpiar.' },
  { name: 'Mixta', color: '#EBC3A0', traits: 'Zona T grasa (frente, nariz, mentón) y mejillas normales o secas.', care: 'Rutina por zonas: control de brillo en zona T, hidratación en mejillas.' },
  { name: 'Seca / alípica', color: '#E9CDB5', traits: 'Falta de lípidos: tirantez, descamación fina, poros poco visibles.', care: 'Limpiadores cremosos, ceramidas, ácido hialurónico, emolientes. Evitar agua muy caliente.' },
  { name: 'Sensible', color: '#F2B5A7', traits: 'Enrojecimiento, ardor o picor ante cosméticos, frío o sol. Barrera cutánea frágil.', care: 'Fórmulas mínimas sin fragancia, calmantes (centella, avena), introducir un activo a la vez.' }
];

const FITZ = [
  { t: 'I', color: '#F8E3D2', desc: 'Piel muy clara, pecas frecuentes', sun: 'Siempre se quema, nunca se broncea', tip: 'Riesgo muy alto: SPF 50+, reaplicar cada 2 h, evitar exposición 10–16 h.' },
  { t: 'II', color: '#F3D3B8', desc: 'Piel clara', sun: 'Se quema con facilidad, bronceado mínimo', tip: 'Riesgo alto: SPF 50+, sombrero y sombra.' },
  { t: 'III', color: '#E8BE93', desc: 'Piel clara a media', sun: 'Se quema moderado, se broncea gradualmente', tip: 'Riesgo moderado: SPF 30–50, cuidado con manchas post-sol.' },
  { t: 'IV', color: '#CE9A6B', desc: 'Piel morena clara', sun: 'Se quema poco, se broncea fácil', tip: 'Tendencia a hiperpigmentación: SPF 30–50 con protección visible/HEV.' },
  { t: 'V', color: '#A66E45', desc: 'Piel morena oscura', sun: 'Rara vez se quema, bronceado intenso', tip: 'Alta tendencia a manchas post-inflamatorias: tratar acné/irritación a tiempo y usar SPF.' },
  { t: 'VI', color: '#6B4429', desc: 'Piel muy oscura', sun: 'Casi nunca se quema', tip: 'Igual necesita SPF; vigilar manchas, cicatrización queloide y activos irritantes.' }
];

const STATES = [
  { name: 'Acné', note: 'Obstrucción folicular e inflamación. Activos: BHA, retinoides, niacinamida, ácido azelaico. Derivar si es quístico o deja cicatriz.' },
  { name: 'Rosácea', note: 'Enrojecimiento persistente y brotes. Evitar calor, alcohol y exfoliantes físicos; calmantes y fotoprotección estricta.' },
  { name: 'Melasma / hiperpigmentación', note: 'Manchas por sol, hormonas o inflamación. Despigmentantes + SPF diario sin falta; resultados graduales.' },
  { name: 'Deshidratación', note: 'Falta de agua (puede haber en cualquier biotipo). Humectantes (ácido hialurónico, glicerina) y sellar con emoliente.' },
  { name: 'Sensibilidad / barrera dañada', note: 'Pausar activos fuertes; reparar con ceramidas, colesterol, ácidos grasos y calmantes.' },
  { name: 'Fotoenvejecimiento', note: 'Arrugas finas, pérdida de firmeza y manchas. Retinoides nocturnos, vitamina C de día, SPF.' },
  { name: 'Poros dilatados / textura irregular', note: 'Exfoliación química suave, retinoides y control de sebo; el tamaño del poro tiene un componente genético.' },
  { name: 'Cicatrices y marcas post-acné', note: 'Marcas rojas/oscuras mejoran con tiempo y activos; las atróficas requieren procedimientos específicos.' }
];

const PYRAMID = [
  { n: 5, name: 'Procedimientos en cabina', ex: 'Peelings, microneedling, láser (según valoración)', w: 30, color: '#B7791F' },
  { n: 4, name: 'Tratamiento con activos', ex: 'Retinoide (PM), vitamina C (AM), despigmentantes, antiacné', w: 52, color: '#C98B2B' },
  { n: 3, name: 'Hidratación y barrera', ex: 'Hidratante con ceramidas, ácido hialurónico, emolientes', w: 72, color: '#DDA24A' },
  { n: 2, name: 'Limpieza adecuada', ex: 'Limpiar AM y PM con producto afín al biotipo; doble limpieza si hay maquillaje/SPF', w: 88, color: '#E8B766' },
  { n: 1, name: 'Fotoprotección diaria', ex: 'SPF 30–50 todos los días, reaplicar; es la base de todo resultado', w: 100, color: '#F0C987' }
];

const ACTIVES = [
  { name: 'Retinol / retinoides', use: 'Antiedad, acné, textura', when: 'PM', avoid: 'Embarazo/lactancia; combinar con AHA/BHA fuertes; sin SPF de día', note: 'Introducir 2 noches por semana; es normal cierta descamación inicial.' },
  { name: 'Vitamina C (ácido ascórbico)', use: 'Antioxidante, luminosidad, manchas', when: 'AM', avoid: 'Pieles muy reactivas a pH bajo', note: 'Potencia la protección solar; conservar en frasco oscuro.' },
  { name: 'Niacinamida', use: 'Control de sebo, barrera, manchas, poros', when: 'AM / PM', avoid: 'Rara vez irrita; empezar con 2–5 %', note: 'Muy versátil y bien tolerada.' },
  { name: 'Ácido hialurónico', use: 'Hidratación (humectante)', when: 'AM / PM', avoid: 'Aplicar sobre piel ligeramente húmeda', note: 'Sellar con crema para evitar que "jale" agua de la piel.' },
  { name: 'AHA (glicólico, mandélico, láctico)', use: 'Exfoliación, textura, luminosidad', when: 'PM', avoid: 'Piel sensible/rosácea; sol sin SPF; mezclar con retinoides', note: 'Mandélico y láctico son más suaves que el glicólico.' },
  { name: 'BHA (ácido salicílico)', use: 'Acné, poros obstruidos, grasa', when: 'AM / PM', avoid: 'Alergia a salicilatos/aspirina; piel muy seca', note: 'Liposoluble: penetra en el poro.' },
  { name: 'Ácido azelaico', use: 'Acné, rosácea, manchas', when: 'AM / PM', avoid: 'Puede dar picor inicial', note: 'Opción amigable para piel sensible y embarazo (valorar con médico).' },
  { name: 'Ácido tranexámico', use: 'Melasma, manchas', when: 'AM / PM', avoid: 'Antecedentes de trombosis (consultar)', note: 'Funciona mejor combinado con SPF y otros despigmentantes.' },
  { name: 'Ceramidas', use: 'Reparar barrera cutánea', when: 'AM / PM', avoid: 'Sin contraindicaciones relevantes', note: 'Base de rutinas para piel seca o sensibilizada.' },
  { name: 'Péptidos', use: 'Firmeza, antiedad suave', when: 'AM / PM', avoid: 'Sin contraindicaciones relevantes', note: 'Buenos para quien no tolera retinoides.' },
  { name: 'Centella asiática', use: 'Calmante, reparador', when: 'AM / PM', avoid: 'Rara alergia a Apiaceae', note: 'Ideal tras procedimientos o brotes de irritación.' },
  { name: 'Filtros solares (SPF)', use: 'Protección UVB/UVA', when: 'AM', avoid: '—', note: 'Cantidad: ~2 mg/cm² (dos dedos para rostro y cuello); reaplicar cada 2 h al sol.' }
];

const INFOGRAPHICS = [
  { id: 'orden', title: 'Orden de aplicación de tu rutina', lines: ['1. Limpiador', '2. Tónico / esencia', '3. Suero o activo (de lo más ligero a lo más espeso)', '4. Contorno de ojos', '5. Hidratante', '6. Protector solar (solo de día, siempre al final)'] },
  { id: 'sol', title: 'Reglas de fotoprotección', lines: ['• SPF 30–50 todos los días, aunque esté nublado', '• Dos dedos de producto para rostro y cuello', '• Reaplicar cada 2 horas si estás al aire libre', '• Usa sombrero y busca la sombra de 10 a 16 h', '• El sol de la ventana también cuenta'] },
  { id: 'activos', title: 'Cómo introducir un activo nuevo', lines: ['• Uno nuevo a la vez, 2 veces por semana', '• Prueba primero en una zona pequeña 24 h', '• Sube la frecuencia cada 1–2 semanas si hay buena tolerancia', '• Si hay ardor intenso, enrojecimiento o descamación: pausa y avisa', '• Nunca omitas el protector solar'] },
  { id: 'cuidado', title: 'Después de un tratamiento en cabina', lines: ['• No te toques ni exfolies la zona', '• Hidrata y usa solo productos indicados', '• Protector solar estricto y sin exposición directa', '• Evita calor intenso (sauna, ejercicio fuerte) 24–48 h', '• Ante cualquier duda, escríbenos'] }
];

type Section = 'biotipos' | 'fitzpatrick' | 'estados' | 'piramide' | 'activos' | 'infografias';
const SECTIONS: { k: Section; label: string }[] = [
  { k: 'biotipos', label: 'Biotipos de piel' }, { k: 'fitzpatrick', label: 'Fototipos Fitzpatrick' }, { k: 'estados', label: 'Estados cutáneos' },
  { k: 'piramide', label: 'Pirámide de skincare' }, { k: 'activos', label: 'Ingredientes activos' }, { k: 'infografias', label: 'Infografías educativas' }
];

export function AtlasTab({ clinic, catalogIngredients }: { clinic: string; catalogIngredients: { name: string; action: string }[] }) {
  const [sec, setSec] = useState<Section>('biotipos');
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const actives = useMemo(() => ACTIVES.filter(a => !ql || `${a.name} ${a.use}`.toLowerCase().includes(ql)), [ql]);
  const fromCatalog = useMemo(() => catalogIngredients.filter(i => !ql || `${i.name} ${i.action}`.toLowerCase().includes(ql)).slice(0, 60), [catalogIngredients, ql]);

  const printCard = (id: string) => {
    const el = document.getElementById(`info-${id}`); if (!el) return;
    const w = window.open('', '_blank', 'width=720,height=900'); if (!w) return;
    w.document.write(`<html><head><title>${el.dataset.title}</title><style>body{font-family:Helvetica,Arial,sans-serif;padding:40px;color:#2D3748}h1{color:#1A365D;font-size:24px;border-bottom:3px solid #B7791F;padding-bottom:10px}li{list-style:none;font-size:18px;margin:14px 0}footer{margin-top:40px;font-size:12px;color:#718096}</style></head><body><h1>${el.dataset.title}</h1><ul>${el.dataset.lines!.split('|').map(l => `<li>${l}</li>`).join('')}</ul><footer>${clinic}</footer></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };

  return (
    <div className="space-y-6" data-testid="atlas-tab">
      <div><h2 className="font-outfit text-2xl font-bold text-slate-800 dark:text-white">Atlas dermocosmético</h2><p className="text-xs text-slate-500 dark:text-luxe-300">Herramientas visuales de apoyo para tus asesorías. Material educativo; no sustituye la valoración profesional.</p></div>
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map(s => <button key={s.k} type="button" data-testid={`atlas-${s.k}`} onClick={() => setSec(s.k)} className={`rounded-xl px-4 py-2 text-xs font-bold ${sec === s.k ? 'bg-amber-500 text-white' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-luxe-300'}`}>{s.label}</button>)}
      </div>

      {sec === 'biotipos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BIOTYPES.map(b => (
            <div key={b.name} className="liquid-glass rounded-3xl p-5 flex gap-4">
              <div className="h-14 w-14 shrink-0 rounded-2xl border border-black/5" style={{ background: b.color }} />
              <div className="space-y-1"><p className="font-outfit font-bold text-slate-800 dark:text-white">{b.name}</p><p className="text-xs text-slate-600 dark:text-luxe-200">{b.traits}</p><p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{b.care}</p></div>
            </div>
          ))}
        </div>
      )}

      {sec === 'fitzpatrick' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {FITZ.map(f => (
            <div key={f.t} className="liquid-glass rounded-3xl p-5 space-y-2">
              <div className="flex items-center gap-3"><div className="h-12 w-12 rounded-full border border-black/10" style={{ background: f.color }} /><div><p className="font-outfit text-lg font-bold text-slate-800 dark:text-white">Tipo {f.t}</p><p className="text-[11px] text-slate-500">{f.desc}</p></div></div>
              <p className="text-xs text-slate-600 dark:text-luxe-200"><strong>Sol:</strong> {f.sun}</p>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{f.tip}</p>
            </div>
          ))}
        </div>
      )}

      {sec === 'estados' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STATES.map(s => <div key={s.name} className="liquid-glass rounded-3xl p-5 space-y-1"><p className="font-outfit font-bold text-slate-800 dark:text-white">{s.name}</p><p className="text-xs text-slate-600 dark:text-luxe-200">{s.note}</p></div>)}
        </div>
      )}

      {sec === 'piramide' && (
        <div className="liquid-glass rounded-3xl p-6 space-y-2" data-testid="pyramid">
          <p className="text-xs text-slate-500 mb-3">De la base (lo imprescindible) a la punta (lo complementario).</p>
          {PYRAMID.map(l => (
            <div key={l.n} className="mx-auto rounded-xl px-4 py-3 text-center" style={{ width: `${l.w}%`, background: l.color }}>
              <p className="text-sm font-bold text-white">{l.name}</p><p className="text-[11px] text-white/90">{l.ex}</p>
            </div>
          ))}
        </div>
      )}

      {sec === 'activos' && (
        <div className="space-y-4">
          <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input data-testid="atlas-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar ingrediente o beneficio..." className="smart-input w-full pl-9 text-xs py-2" /></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {actives.map(a => (
              <div key={a.name} className="liquid-glass rounded-3xl p-5 space-y-1" data-testid="atlas-active">
                <div className="flex items-center justify-between"><p className="font-outfit font-bold text-slate-800 dark:text-white">{a.name}</p><span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">{a.when}</span></div>
                <p className="text-xs text-slate-600 dark:text-luxe-200"><strong>Para:</strong> {a.use}</p>
                <p className="text-xs text-red-600"><strong>Precauciones:</strong> {a.avoid}</p>
                <p className="text-xs text-slate-500">{a.note}</p>
              </div>
            ))}
          </div>
          {fromCatalog.length > 0 && (
            <div className="liquid-glass rounded-3xl p-5 space-y-2">
              <p className="font-outfit text-sm font-bold text-slate-800 dark:text-white">Activos de tu catálogo ({fromCatalog.length})</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{fromCatalog.map(i => <p key={i.name} className="text-xs text-slate-600 dark:text-luxe-200"><strong>{i.name}</strong>{i.action ? ` — ${i.action}` : ''}</p>)}</div>
            </div>
          )}
        </div>
      )}

      {sec === 'infografias' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {INFOGRAPHICS.map(i => (
            <div key={i.id} id={`info-${i.id}`} data-title={i.title} data-lines={i.lines.join('|')} className="liquid-glass rounded-3xl p-5 space-y-2">
              <div className="flex items-start justify-between gap-2"><p className="font-outfit font-bold text-slate-800 dark:text-white">{i.title}</p><button type="button" onClick={() => printCard(i.id)} className="flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-600"><Printer className="w-3.5 h-3.5" />Imprimir</button></div>
              <ul className="space-y-1">{i.lines.map(l => <li key={l} className="text-xs text-slate-600 dark:text-luxe-200">{l}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
