// Prueba de extremo a extremo del cobro: requiere mock-turso (:8787), dev-license-worker (:8788) y mock-stripe (:8789).
import crypto from 'node:crypto';
const API = 'http://localhost:8788';
const post = (p, b, h = {}) => fetch(API + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) }).then(r => r.json());
const sign = (raw, secret = 'whsec_test', t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const hook = (event, secret) => { const raw = JSON.stringify(event); return post('/stripe/webhook', raw, { 'Stripe-Signature': sign(raw, secret) }); };
let fails = 0; const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + name, cond ? '' : extra); if (!cond) fails++; };

const email = `bill${Date.now()}@example.com`;
const rc = await post('/account/request-code', { email });
const v = await post('/account/verify', { email, code: rc.devCode, deviceId: 'dev-bill-' + Date.now() });
const key = v.licenseKey; ok('cuenta creada en prueba', v.account.status === 'trial');
const acctId = (await (await fetch('http://localhost:8787/v2/pipeline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql: 'SELECT id FROM accounts WHERE email = ?', args: [{ type: 'text', value: email }] } }] }) })).json()).results[0].response.result.rows[0][0].value;

// Checkout: el precio lo calcula el servidor (el cliente manda un total falso que se ignora)
let c = await post('/billing/checkout', { licenseKey: key, plan: 'pro', months: 12, total: 1, returnUrl: 'http://localhost:5176/cosmetology/' });
ok('checkout pago único devuelve url', c.ok && c.url, JSON.stringify(c)); ok('total 12 meses Pro = 2799', c.total === 2799, c.total);
c = await post('/billing/checkout', { licenseKey: key, plan: 'pro', months: 1, returnUrl: 'http://localhost:5176/cosmetology/' }); ok('checkout mensual', c.ok && c.total === 299);
c = await post('/billing/checkout', { licenseKey: key, plan: 'pro', months: 5 }); ok('periodo inválido rechazado', !c.ok);
c = await post('/billing/checkout', { licenseKey: 'DERM-NOPE', plan: 'pro', months: 3 }); ok('clave inexistente rechazada', !c.ok);
const calls = await (await fetch('http://localhost:8789/calls')).json();
const pay = calls.find(x => x.body.mode === 'payment'); const sub = calls.find(x => x.body.mode === 'subscription');
ok('pago único: amount 279900 mxn + oxxo', pay.body['line_items[0][price_data][unit_amount]'] === '279900' && pay.body['allowed_payment_method_types[1]'] === 'oxxo' && pay.body.customer_creation === 'always', JSON.stringify(pay.body));
ok('suscripción: recurring month, solo tarjeta', sub.body['line_items[0][price_data][recurring][interval]'] === 'month' && !sub.body['allowed_payment_method_types[1]']);
ok('auth Bearer con la llave secreta', pay.auth === 'Bearer sk_test_mock');

// Webhook: firma
ok('firma inválida rechazada', (await hook({ id: 'e0', type: 'x' }, 'otro_secreto')).error === 'bad_signature');
ok('sin firma rechazado', (await post('/stripe/webhook', '{}')).error === 'bad_signature');

// Pago único aprobado -> +12 meses
const sess = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'payment', payment_status: 'paid', client_reference_id: acctId, customer: 'cus_T1', metadata: { account_id: acctId, plan: 'pro', months: '12' } } } };
ok('webhook pago aceptado', (await hook(sess)).ok);
let val = await post('/validate', { licenseKey: key, deviceId: 'dev-bill-x' });
ok('cuenta activa plan pro ~12 meses', val.account.status === 'active' && val.account.plan === 'pro' && val.account.daysLeft >= 364 && val.account.hasBilling, JSON.stringify(val.account));
ok('webhook repetido es idempotente', (await hook(sess)).duplicate === true);
val = await post('/validate', { licenseKey: key, deviceId: 'dev-bill-x' }); ok('no se sumó dos veces', val.account.daysLeft <= 366, val.account.daysLeft);

// OXXO pendiente no da acceso; al confirmarse sí (otra cuenta)
const email2 = `oxxo${Date.now()}@example.com`; const rcG = await post('/account/request-code', { email: email2 });
const vG = await post('/account/verify', { email: email2, code: rcG.devCode, deviceId: 'dev-oxxo-' + Date.now() });
const id2 = (await (await fetch('http://localhost:8787/v2/pipeline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql: 'SELECT id FROM accounts WHERE email = ?', args: [{ type: 'text', value: email2 }] } }] }) })).json()).results[0].response.result.rows[0][0].value;
await hook({ id: 'evt_o1', type: 'checkout.session.completed', data: { object: { mode: 'payment', payment_status: 'unpaid', client_reference_id: id2, customer: 'cus_O', metadata: { plan: 'esencial', months: '3' } } } });
let v2v = await post('/validate', { licenseKey: vG.licenseKey, deviceId: 'dev-oxxo-z' }); ok('OXXO sin pagar no activa', v2v.account.status === 'trial', v2v.account.status);
await hook({ id: 'evt_o2', type: 'checkout.session.async_payment_succeeded', data: { object: { mode: 'payment', payment_status: 'paid', client_reference_id: id2, customer: 'cus_O', metadata: { plan: 'esencial', months: '3' } } } });
v2v = await post('/validate', { licenseKey: vG.licenseKey, deviceId: 'dev-oxxo-z' }); ok('OXXO pagado activa Esencial 3 meses', v2v.account.status === 'active' && v2v.account.plan === 'esencial' && v2v.account.daysLeft >= 89 && v2v.account.maxDevices === 1, JSON.stringify(v2v.account));

// Suscripción: invoice.paid fija paid_until al fin del periodo (+gracia); cancelar conserva hasta esa fecha
const end = Math.floor(Date.now() / 1000) + 30 * 86400;
await hook({ id: 'evt_s1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', payment_status: 'paid', client_reference_id: id2, customer: 'cus_S', metadata: { plan: 'clinica', months: '1' } } } });
await hook({ id: 'evt_s2', type: 'invoice.paid', data: { object: { customer: 'cus_S', subscription_details: { metadata: { plan: 'clinica' } }, lines: { data: [{ period: { end } }] } } } });
v2v = await post('/validate', { licenseKey: vG.licenseKey, deviceId: 'dev-oxxo-z' });
ok('suscripción activa Clínica ~32 días', v2v.account.plan === 'clinica' && v2v.account.daysLeft >= 31 && v2v.account.maxDevices === 6, JSON.stringify(v2v.account));
await hook({ id: 'evt_s3', type: 'customer.subscription.deleted', data: { object: { customer: 'cus_S' } } });
v2v = await post('/validate', { licenseKey: vG.licenseKey, deviceId: 'dev-oxxo-z' }); ok('cancelada: marcada pero conserva acceso', v2v.account.canceled && v2v.account.status === 'active');

// Portal
let p = await post('/billing/portal', { licenseKey: key, returnUrl: 'http://localhost:5176/cosmetology/' }); ok('portal devuelve url', p.ok && p.url, JSON.stringify(p));
p = await post('/billing/portal', { licenseKey: v.licenseKey.replace(/.$/, 'X') }); ok('portal sin cuenta rechazado', !p.ok);

// ---- Acceso gratis (admin) ----
const adm = (b, k = 'admin-test-key-1234567890') => fetch(API + '/admin/grant', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': k }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, ...(await r.json()) }));
const gmail = `gift${Date.now()}@example.com`;
let g = await adm({ email: gmail, plan: 'pro', months: 3 }, 'clave-incorrecta'); ok('admin: clave incorrecta rechazada', g.status === 403);
g = await adm({ email: gmail, plan: 'pro', months: 3 }); ok('admin: regala 3 meses Pro a correo nuevo', g.ok && g.account.status === 'active' && g.account.plan === 'pro' && g.account.daysLeft >= 88, JSON.stringify(g));
g = await adm({ email: gmail, plan: 'clinica', months: 2 }); ok('admin: segundo regalo suma meses y cambia plan', g.ok && g.account.plan === 'clinica' && g.account.daysLeft >= 148, JSON.stringify(g));
g = await adm({ email: gmail, plan: 'pro', months: 99 }); ok('admin: meses inválidos rechazados', !g.ok);
const rcGift = await post('/account/request-code', { email: gmail }); const vGift = await post('/account/verify', { email: gmail, code: rcGift.devCode, deviceId: 'dev-gift-' + Date.now() });
ok('regalo: la persona entra con su correo y tiene acceso activo', vGift.ok && vGift.account.status === 'active', JSON.stringify(vGift));
g = await adm({ email: gmail, revoke: true }); ok('admin: quitar acceso', g.ok && g.account.status !== 'active', JSON.stringify(g));
c = await post('/billing/checkout', { licenseKey: key, plan: 'pro', months: 3 }); console.log('  (checkout) ->', JSON.stringify(c).slice(0,120)); const cs = (await (await fetch('http://localhost:8789/calls')).json()).filter(x => x.body && x.body.mode).pop() || { body: {} };
ok('checkout acepta códigos de promoción', cs.body.allow_promotion_codes === 'true', JSON.stringify(cs.body));
console.log(fails ? `\n${fails} FALLAS` : '\nTODO OK'); process.exit(fails ? 1 : 0);
