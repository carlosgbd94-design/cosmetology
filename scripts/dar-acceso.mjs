// Da (o quita) acceso gratis a una persona. Uso:
//   $env:ADMIN_KEY="tu-clave"; node scripts/dar-acceso.mjs correo@ejemplo.com pro 3     (3 meses de plan Pro gratis)
//   $env:ADMIN_KEY="tu-clave"; node scripts/dar-acceso.mjs correo@ejemplo.com quitar     (termina el acceso regalado)
// La persona entra en la app con ese correo (le llega su código). Planes: esencial | pro | clinica. Meses: 1 a 36.
const API = process.env.LICENSE_API || 'https://dermatique-license-worker.carlosgbd94.workers.dev';
const [email, planOrAction, months] = process.argv.slice(2);
if (!process.env.ADMIN_KEY) { console.error('Falta la variable ADMIN_KEY (la clave de administración que guardaste en Cloudflare).'); process.exit(1); }
if (!email || !planOrAction) { console.error('Uso: node scripts/dar-acceso.mjs correo plan meses   |   node scripts/dar-acceso.mjs correo quitar'); process.exit(1); }
const body = planOrAction === 'quitar' ? { email, revoke: true } : { email, plan: planOrAction, months: Number(months || 1) };
const r = await fetch(API + '/admin/grant', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': process.env.ADMIN_KEY }, body: JSON.stringify(body) });
const j = await r.json().catch(() => ({}));
if (!j.ok) { console.error('Error:', r.status, j.error || ''); process.exit(1); }
const a = j.account;
console.log(`Listo: ${a.email} -> plan ${a.plan}, estado ${a.status}, acceso hasta ${a.paidUntil || 'sin pago'} (${a.daysLeft} días).`);
