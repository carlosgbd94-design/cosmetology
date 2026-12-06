// Prueba de los recordatorios automáticos: requiere mock-turso (:8787). Resend se simula en :8790.
import http from 'node:http';
import worker, { runReminders, clinicLocalToMs } from '../cloudflare-worker/license-worker.js';
const sent = [];
const resend = http.createServer(async (req, res) => { const c = []; for await (const x of req) c.push(x); sent.push(JSON.parse(Buffer.concat(c).toString())); res.setHeader('Content-Type', 'application/json'); res.end('{"id":"x"}'); }).listen(8790);
const env = { TURSO_URL: 'http://localhost:8787', TURSO_TOKEN: 'mock', RESEND_API_KEY: 're_test', RESEND_API_BASE: 'http://localhost:8790', MAIL_FROM: 'Skinara <hola@skinara.mx>', DEV_RETURN_CODE: '1', CODE_SECRET: 'dev' };
const q = async (sql, args = []) => (await (await fetch('http://localhost:8787/v2/pipeline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args: args.map(v => v === null ? { type: 'null' } : { type: 'text', value: String(v) }) } }] }) })).json()).results[0];
let fails = 0; const ok = (n, c, e = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n, c ? '' : e); if (!c) fails++; };
const post = (p, b) => worker.fetch(new Request('http://x' + p, { method: 'POST', body: JSON.stringify(b) }), env, {}).then(r => r.json());

// Conversión de zona horaria: 12:00 en CDMX = 18:00 UTC (sin horario de verano desde 2022)
ok('hora local -> UTC', new Date(clinicLocalToMs('2026-12-07T12:00', 'America/Mexico_City')).toISOString() === '2026-12-07T18:00:00.000Z');

const NOW = Date.parse('2026-12-07T18:00:00Z'); // 12:00 hora CDMX
const loc = h => new Date(NOW + h * 3600000 - 6 * 3600000).toISOString().slice(0, 16);
const mk = (id, h, extra = {}) => ({ id, clientName: 'Ana López', email: `${id}@example.com`, serviceName: 'Limpieza facial', start: loc(h), end: loc(h + 1), status: 'pendiente', ...extra });
const appts = [mk('a1', 10), mk('b1', 30), mk('c1', 5, { reminderSentAt: '2026-12-06T10:00:00Z' }), mk('d1', 8, { status: 'cancelada' }), mk('e1', 6, { email: '' }), mk('f1', -2)];

const mkClinic = async (key, plan, trialEnds, paidUntil, enabled = true) => {
  const tbl = `usr_${key.toLowerCase().replace(/[^a-z0-9]/g, '_')}_app_settings`;
  await q(`CREATE TABLE IF NOT EXISTS ${tbl} (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT NOT NULL)`);
  await q(`DELETE FROM ${tbl}`);
  await q(`INSERT INTO ${tbl} VALUES ('reminder_settings', ?, '2026-12-01')`, [JSON.stringify({ enabled, clinicName: 'Cabina Rosa' })]);
  await q(`INSERT INTO ${tbl} VALUES ('appointments', ?, '2026-12-01')`, [JSON.stringify(appts)]);
  await q(`CREATE TABLE IF NOT EXISTS licenses (license_key TEXT PRIMARY KEY, paypal_order_id TEXT UNIQUE, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  await q(`CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, license_key TEXT UNIQUE NOT NULL, plan TEXT NOT NULL DEFAULT 'pro', created_at TEXT NOT NULL, trial_ends_at TEXT NOT NULL, paid_until TEXT, stripe_customer_id TEXT, canceled_at TEXT)`);
  await q(`DELETE FROM accounts WHERE license_key = ?`, [key]);
  if (plan) await q(`INSERT INTO accounts (id,email,license_key,plan,created_at,trial_ends_at,paid_until) VALUES (?,?,?,?,?,?,?)`, ['A-' + key, key + '@t.com', key, plan, '2026-12-01T00:00:00Z', trialEnds, paidUntil]);
  return tbl;
};
const apptsOf = async tbl => JSON.parse((await q(`SELECT value FROM ${tbl} WHERE key='appointments'`)).response.result.rows[0][0].value);
// limpia clínicas de pruebas anteriores
for (const r of (await q(`SELECT name FROM sqlite_master WHERE name LIKE 'usr_t%_app_settings'`)).response.result.rows) await q(`DROP TABLE ${r[0].value}`);

const tPro = await mkClinic('T-PRO', 'pro', '2026-12-30T00:00:00Z', null);            // prueba vigente (Pro): sí
const tEsc = await mkClinic('T-ESC', 'esencial', '2026-12-01T00:00:00Z', '2027-03-01T00:00:00Z'); // Esencial pagado: no
const tRO = await mkClinic('T-RO', 'pro', '2026-12-01T00:00:00Z', null);              // prueba vencida (solo lectura): no
const tOff = await mkClinic('T-OFF', 'pro', '2026-12-30T00:00:00Z', null, false);     // interruptor apagado: no
const tLeg = await mkClinic('T-LEG', null, null, null);                                // licencia anterior sin cuenta: sí

const r = await runReminders(env, NOW);
const emails = sent.map(s => s.to[0]);
const proSent = (await apptsOf(tPro)).filter(a => a.reminderSentAt && a.reminderSentAt.startsWith('2026-12-07')).map(a => a.id);
ok('Pro envía solo las citas válidas (a1, e1 sin correo no)', JSON.stringify(proSent) === '["a1"]', JSON.stringify(proSent));
ok('Esencial no envía', !(await apptsOf(tEsc)).some(a => a.reminderSentAt?.startsWith('2026-12-07')));
ok('solo lectura no envía', !(await apptsOf(tRO)).some(a => a.reminderSentAt?.startsWith('2026-12-07')));
ok('interruptor apagado no envía', !(await apptsOf(tOff)).some(a => a.reminderSentAt?.startsWith('2026-12-07')));
ok('licencia anterior sí envía', (await apptsOf(tLeg)).some(a => a.id === 'a1' && a.reminderSentAt?.startsWith('2026-12-07')));
ok('2 correos en total (Pro + anterior)', sent.length === 2 && emails.every(e => e === 'a1@example.com'), JSON.stringify(emails));
ok('contenido del correo', sent[0].subject.includes('Cabina Rosa') && sent[0].html.includes('Limpieza facial') && sent[0].html.includes('Ana') && sent[0].from.startsWith('Skinara'), sent[0].subject);
const again = await runReminders(env, NOW); ok('segunda ejecución no duplica', sent.length === 2 && again.sent === 0, JSON.stringify(again));
const night = await runReminders(env, Date.parse('2026-12-07T09:00:00Z')); // 03:00 CDMX
ok('de noche no envía', night.skippedNight === true);
console.log(JSON.stringify(r));
resend.close(); console.log(fails ? `\n${fails} FALLAS` : '\nTODO OK'); process.exit(fails ? 1 : 0);
