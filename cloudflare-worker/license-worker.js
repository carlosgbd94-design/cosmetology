export default {
  // Cron (cada 15 min): recordatorios automáticos de cita. Ver runReminders al final del archivo.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runReminders(env).catch(e => console.error('reminders', e)));
  },

  async fetch(request, env, ctx) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return new Response('Dermatique License API', { status: 200 });
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === '/issue') {
        return await handleIssue(request, env, corsHeaders);
      }
      if (url.pathname === '/account/request-code') {
        return await handleRequestCode(request, env, corsHeaders);
      }
      if (url.pathname === '/account/verify') {
        return await handleVerifyCode(request, env, corsHeaders);
      }
      if (url.pathname === '/billing/checkout') {
        return await handleCheckout(request, env, corsHeaders);
      }
      if (url.pathname === '/billing/portal') {
        return await handlePortal(request, env, corsHeaders);
      }
      if (url.pathname === '/admin/grant') {
        return await handleAdminGrant(request, env, corsHeaders);
      }
      if (url.pathname === '/stripe/webhook') {
        return await handleStripeWebhook(request, env, corsHeaders);
      }
      // /validate y la raíz "/" hacen lo mismo, para no romper al cliente actual
      return await handleValidate(request, env, corsHeaders);
    } catch (e) {
      return new Response(JSON.stringify({ valid: false, error: String(e && e.message || e) }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};

// Tope de dispositivos distintos que pueden activar una misma licencia. Sin este límite, una sola
// clave se podía usar en cualquier cantidad de dispositivos (y compartirse sin control); con un tope
// de exactamente 1 se obligaría a comprar de nuevo por cada dispositivo legítimo del mismo cliente
// (celular + tablet + laptop). 3 cubre el uso normal de un mismo profesional sin abrir la puerta a
// reventa masiva de una sola clave.
const MAX_DEVICES_PER_LICENSE = 3;

// ---- Turso ----
function encodeValue(v) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  return { type: 'text', value: String(v) };
}

async function tursoQuery(env, sql, args = []) {
  const resp = await fetch(`${env.TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.TURSO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args: args.map(encodeValue) } }, { type: 'close' }] })
  });
  const json = await resp.json();
  const result = json.results[0];
  if (result.type === 'error') throw new Error('Turso: ' + result.error.message);
  const execResult = result.response.result;
  const cols = execResult.cols.map(c => c.name);
  return execResult.rows.map(row => {
    const obj = {};
    row.forEach((val, idx) => { obj[cols[idx]] = val.type === 'null' ? null : val.value; });
    return obj;
  });
}

// ---- Dispositivos por licencia ----
async function ensureDeviceTable(env) {
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS license_devices (
    license_key TEXT NOT NULL,
    device_id TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (license_key, device_id)
  )`);
}

function sanitizeDeviceId(raw) {
  const id = String(raw || '').trim();
  if (!id || id.length > 128) return '';
  return id;
}

// Registra el dispositivo contra la licencia si hay cupo. No es transaccional (SELECT + INSERT
// separados): para el volumen de esta app el riesgo de una carrera justo en el cupo #3 es aceptable,
// a cambio de no complicar el Worker con transacciones explícitas de Turso.
// Además de aceptar/rechazar, regresa cuántos dispositivos hay usados vs. el tope, para que el
// cliente pueda mostrarle al especialista "2 de 3 dispositivos" sin tener que adivinarlo.
async function registerDevice(env, licenseKey, deviceId, maxDevices = MAX_DEVICES_PER_LICENSE) {
  if (!deviceId) return { ok: true }; // clientes viejos sin deviceId: no se bloquean, tampoco cuentan
  await ensureDeviceTable(env);
  const rows = await tursoQuery(env, `SELECT device_id FROM license_devices WHERE license_key = ?`, [licenseKey]);
  if (rows.some(r => r.device_id === deviceId)) {
    return { ok: true, used: rows.length, max: maxDevices }; // ya activado antes aquí
  }
  if (rows.length >= maxDevices) {
    return { ok: false, reason: 'device_limit', used: rows.length, max: maxDevices };
  }
  await tursoQuery(env, `INSERT INTO license_devices (license_key, device_id) VALUES (?, ?)`, [licenseKey, deviceId]);
  return { ok: true, used: rows.length + 1, max: maxDevices };
}

// ---- Validación de licencias ----
async function handleValidate(request, env, corsHeaders) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ valid: false }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const key = (body.licenseKey || '').trim().toUpperCase();
  const deviceId = sanitizeDeviceId(body.deviceId);
  if (!key) {
    return new Response(JSON.stringify({ valid: false }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // La clave maestra del dueño no está sujeta al límite de dispositivos.
  if (env.MASTER_LICENSE_KEY && key === env.MASTER_LICENSE_KEY) {
    return new Response(JSON.stringify({ valid: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const rows = await tursoQuery(env, `SELECT status FROM licenses WHERE license_key = ?`, [key]);
  const licenseValid = rows.length > 0 && rows[0].status === 'active';
  if (!licenseValid) {
    return new Response(JSON.stringify({ valid: false }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  // Licencias que pertenecen a una cuenta (prueba/suscripción): se devuelve su estado de acceso.
  // Las licencias antiguas (PayPal / clave) no tienen cuenta: acceso completo, sin cambios.
  let account = null;
  try { account = await accountForLicense(env, key); } catch (e) { /* tabla aún no existe: licencia heredada */ }
  // Cuenta "locked" (prueba + gracia terminadas): sigue entrando en SOLO LECTURA para poder ver sus datos y pagar.

  const deviceCheck = await registerDevice(env, key, deviceId, account ? account.maxDevices : MAX_DEVICES_PER_LICENSE);
  const devices = deviceCheck.used != null ? { used: deviceCheck.used, max: deviceCheck.max } : undefined;
  if (!deviceCheck.ok) {
    return new Response(JSON.stringify({ valid: false, reason: deviceCheck.reason, devices }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  return new Response(JSON.stringify({ valid: true, devices, account }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// ---- PayPal ----
async function getPayPalAccessToken(env) {
  const resp = await fetch('https://api-m.paypal.com/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });
  const data = await resp.json();
  if (!data.access_token) throw new Error('No se pudo autenticar con PayPal: ' + JSON.stringify(data));
  return data.access_token;
}

function generateLicenseKey() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const seg = () => Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `DERM-${seg()}-${seg()}-${seg()}`;
}

// Emite una licencia real solo después de confirmar contra la API de PayPal que la orden existe
// y el pago se completó. Idempotente: si ya se emitió una licencia para esa orden, regresa la misma.
// El dispositivo que completa la compra se registra como el primero de los 3 disponibles.
async function handleIssue(request, env, corsHeaders) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'invalid_body' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const orderId = (body.orderId || '').trim();
  const deviceId = sanitizeDeviceId(body.deviceId);
  if (!orderId) {
    return new Response(JSON.stringify({ error: 'missing_order_id' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const existing = await tursoQuery(env, `SELECT license_key FROM licenses WHERE paypal_order_id = ?`, [orderId]);
  if (existing.length > 0) {
    let devices;
    if (deviceId) {
      try {
        const dc = await registerDevice(env, existing[0].license_key, deviceId);
        devices = dc.used != null ? { used: dc.used, max: dc.max } : undefined;
      } catch (e) {}
    }
    return new Response(JSON.stringify({ licenseKey: existing[0].license_key, devices }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const accessToken = await getPayPalAccessToken(env);
  const orderResp = await fetch(`https://api-m.paypal.com/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const order = await orderResp.json();

  if (!orderResp.ok) {
    return new Response(JSON.stringify({ error: 'order_lookup_failed', detail: order }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  if (order.status !== 'COMPLETED' && order.status !== 'APPROVED') {
    return new Response(JSON.stringify({ error: 'payment_not_completed', status: order.status }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const licenseKey = generateLicenseKey();
  await tursoQuery(
    env,
    `INSERT INTO licenses (license_key, paypal_order_id, status, created_at) VALUES (?, ?, 'active', CURRENT_TIMESTAMP)`,
    [licenseKey, orderId]
  );

  let devices;
  if (deviceId) {
    try {
      const dc = await registerDevice(env, licenseKey, deviceId);
      devices = dc.used != null ? { used: dc.used, max: dc.max } : undefined;
    } catch (e) {}
  }

  return new Response(JSON.stringify({ licenseKey, devices }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}


// ═════════════════════ Cuentas, código por correo y prueba de 7 días ═════════════════════
// Una cuenta es un correo + una licencia interna (misma mecánica de claves y dispositivos de siempre,
// así los datos y la sincronización no cambian). El estado de acceso se calcula aquí, en el servidor:
//   trial (7 días) -> active (paid_until vigente) -> read_only (30 días de gracia) -> locked.

const TRIAL_DAYS = 7;
const READ_ONLY_DAYS = 30;
const CODE_TTL_MIN = 10;
const MAX_CODES_PER_HOUR = 5;
const MAX_CODE_ATTEMPTS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const PLAN_LIMITS = {
  esencial: { maxDevices: 1 },
  pro: { maxDevices: 3 },
  clinica: { maxDevices: 6 }
};

function json(body, corsHeaders, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

async function ensureAccountTables(env) {
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS licenses (
    license_key TEXT PRIMARY KEY, paypal_order_id TEXT UNIQUE, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, license_key TEXT UNIQUE NOT NULL,
    plan TEXT NOT NULL DEFAULT 'pro', created_at TEXT NOT NULL, trial_ends_at TEXT NOT NULL,
    paid_until TEXT, stripe_customer_id TEXT, canceled_at TEXT)`);
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS account_codes (
    email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`);
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS trial_devices (device_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, created_at TEXT NOT NULL)`);
}

function normEmail(raw) {
  const e = String(raw || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 160 ? e : '';
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6, '0');
}

// Estado de acceso calculado en el servidor a partir de fechas (el cliente nunca decide).
export function computeAccess(acc, now = Date.now()) {
  const t = d => (d ? Date.parse(d) : 0);
  const paidUntil = t(acc.paid_until);
  const trialEnds = t(acc.trial_ends_at);
  let status;
  if (paidUntil > now) status = 'active';
  else if (trialEnds > now && !paidUntil) status = 'trial';
  else if (now < Math.max(paidUntil, trialEnds) + READ_ONLY_DAYS * DAY_MS) status = 'read_only';
  else status = 'locked';
  const endsAt = status === 'active' ? paidUntil : trialEnds;
  return {
    email: acc.email,
    plan: acc.plan,
    status,
    trialEndsAt: acc.trial_ends_at,
    paidUntil: acc.paid_until || null,
    daysLeft: status === 'trial' || status === 'active' ? Math.max(0, Math.ceil((endsAt - now) / DAY_MS)) : 0,
    readOnly: status === 'read_only',
    locked: status === 'locked',
    maxDevices: (PLAN_LIMITS[acc.plan] || PLAN_LIMITS.pro).maxDevices,
    hasBilling: !!acc.stripe_customer_id,
    canceled: !!acc.canceled_at
  };
}

async function accountForLicense(env, licenseKey) {
  const rows = await tursoQuery(env, `SELECT * FROM accounts WHERE license_key = ?`, [licenseKey]);
  return rows.length ? computeAccess(rows[0]) : null;
}

async function sendCodeEmail(env, email, code) {
  if (!env.RESEND_API_KEY) return false;
  const resp = await fetch((env.RESEND_API_BASE || 'https://api.resend.com') + '/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM || 'Skinara <onboarding@resend.dev>',
      to: [email],
      subject: `Tu código de acceso: ${code}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px"><h2 style="margin:0 0 8px">Tu código de acceso</h2><p style="color:#555">Escríbelo en la pantalla de inicio. Vence en ${CODE_TTL_MIN} minutos.</p><p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:20px 0">${code}</p><p style="color:#999;font-size:12px">Si no lo pediste, ignora este correo.</p></div>`
    })
  });
  return resp.ok;
}

async function handleRequestCode(request, env, corsHeaders) {
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'invalid_body' }, corsHeaders, 400); }
  const email = normEmail(body.email);
  if (!email) return json({ ok: false, error: 'invalid_email' }, corsHeaders, 400);
  await ensureAccountTables(env);

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recent = await tursoQuery(env, `SELECT COUNT(*) AS n FROM account_codes WHERE email = ? AND created_at > ?`, [email, since]);
  if (Number(recent[0].n) >= MAX_CODES_PER_HOUR) return json({ ok: false, error: 'rate_limited' }, corsHeaders, 429);

  const code = randomCode();
  const hash = await sha256Hex(`${email}:${code}:${env.CODE_SECRET || 'dev-secret'}`);
  const now = new Date();
  await tursoQuery(env, `INSERT INTO account_codes (email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)`,
    [email, hash, new Date(now.getTime() + CODE_TTL_MIN * 60000).toISOString(), now.toISOString()]);

  const sent = await sendCodeEmail(env, email, code);
  // Solo en desarrollo (DEV_RETURN_CODE=1) se devuelve el código en la respuesta; en producción jamás.
  if (!sent && env.DEV_RETURN_CODE !== '1') return json({ ok: false, error: 'email_unavailable' }, corsHeaders, 503);
  return json({ ok: true, ...(env.DEV_RETURN_CODE === '1' ? { devCode: code } : {}) }, corsHeaders);
}

async function handleVerifyCode(request, env, corsHeaders) {
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'invalid_body' }, corsHeaders, 400); }
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const deviceId = sanitizeDeviceId(body.deviceId);
  if (!email || code.length !== 6) return json({ ok: false, error: 'invalid_code' }, corsHeaders, 400);
  await ensureAccountTables(env);

  const rows = await tursoQuery(env, `SELECT rowid AS rid, code_hash, expires_at, attempts FROM account_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1`, [email]);
  const row = rows[0];
  if (!row || Date.parse(row.expires_at) < Date.now()) return json({ ok: false, error: 'code_expired' }, corsHeaders, 400);
  if (Number(row.attempts) >= MAX_CODE_ATTEMPTS) return json({ ok: false, error: 'too_many_attempts' }, corsHeaders, 429);
  const hash = await sha256Hex(`${email}:${code}:${env.CODE_SECRET || 'dev-secret'}`);
  if (hash !== row.code_hash) {
    await tursoQuery(env, `UPDATE account_codes SET attempts = attempts + 1 WHERE rowid = ?`, [Number(row.rid)]);
    return json({ ok: false, error: 'wrong_code' }, corsHeaders, 400);
  }
  await tursoQuery(env, `DELETE FROM account_codes WHERE email = ?`, [email]); // un código sirve una sola vez

  let acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE email = ?`, [email]))[0];
  let isNew = false;
  let trialDenied = false;
  if (!acc) {
    isNew = true;
    const id = 'A-' + crypto.randomUUID();
    const licenseKey = generateLicenseKey();
    const now = new Date();
    // Una prueba por dispositivo: si este dispositivo ya activó la prueba de otra cuenta, no se regala otra.
    if (deviceId) {
      const used = await tursoQuery(env, `SELECT account_id FROM trial_devices WHERE device_id = ?`, [deviceId]);
      if (used.length) trialDenied = true;
    }
    const trialEnds = trialDenied ? now.toISOString() : new Date(now.getTime() + TRIAL_DAYS * DAY_MS).toISOString();
    await tursoQuery(env, `INSERT INTO licenses (license_key, paypal_order_id, status, created_at) VALUES (?, ?, 'active', CURRENT_TIMESTAMP)`, [licenseKey, 'acct:' + id]);
    await tursoQuery(env, `INSERT INTO accounts (id, email, license_key, plan, created_at, trial_ends_at) VALUES (?, ?, ?, 'pro', ?, ?)`, [id, email, licenseKey, now.toISOString(), trialEnds]);
    if (deviceId && !trialDenied) await tursoQuery(env, `INSERT OR IGNORE INTO trial_devices (device_id, account_id, created_at) VALUES (?, ?, ?)`, [deviceId, id, now.toISOString()]);
    acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE id = ?`, [id]))[0];
  }

  const access = computeAccess(acc);

  const deviceCheck = await registerDevice(env, acc.license_key, deviceId, access.maxDevices);
  if (!deviceCheck.ok) return json({ ok: false, error: 'device_limit', devices: { used: deviceCheck.used, max: deviceCheck.max } }, corsHeaders, 403);
  const devices = deviceCheck.used != null ? { used: deviceCheck.used, max: deviceCheck.max } : undefined;
  return json({ ok: true, isNew, trialDenied, licenseKey: acc.license_key, account: access, devices }, corsHeaders);
}


// ═════════════════════ Cobros con Stripe (Checkout, webhook y portal) ═════════════════════
// Secretos del Worker (nunca en el cliente): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET. Variable: APP_URL
// (dirección pública de la app, a la que regresa Stripe). El precio SIEMPRE se calcula aquí; lo que mande
// el navegador solo elige plan y periodo. Debe coincidir con src/plans.ts.
const PLAN_PRICES = { esencial: 149, pro: 299, clinica: 599 }; // MXN / mes
const PERIOD_DISCOUNT = { 1: 0, 3: 0.08, 6: 0.15, 12: 0.22 };
const PLAN_NAMES = { esencial: 'Esencial', pro: 'Pro', clinica: 'Clínica' };
const SUB_GRACE_DAYS = 2; // margen para reintentos de cobro de la suscripción

const priceTotal = (plan, months) => Math.round(PLAN_PRICES[plan] * months * (1 - PERIOD_DISCOUNT[months]));

function stripeBase(env) { return env.STRIPE_API_BASE || 'https://api.stripe.com'; }

// Stripe usa formularios con corchetes: a[b][0][c]=valor
function flattenParams(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') flattenParams(v, key, out); else out.push([key, String(v)]);
  }
  return out;
}

async function stripeApi(env, path, params) {
  if (!env.STRIPE_SECRET_KEY) throw new Error('stripe_not_configured');
  const body = new URLSearchParams(flattenParams(params, '', []));
  const resp = await fetch(`${stripeBase(env)}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error('stripe: ' + ((data && data.error && data.error.message) || resp.status));
  return data;
}

function safeReturnUrl(env, requested, suffix) {
  const base = env.APP_URL || '';
  let u = base;
  try {
    const r = new URL(String(requested || ''));
    const local = r.hostname === 'localhost' || r.hostname === '127.0.0.1';
    if ((base && String(requested).startsWith(base)) || (!base && local) || (local && env.ALLOW_LOCAL_RETURN === '1')) u = r.origin + r.pathname;
  } catch (e) { /* usa APP_URL */ }
  if (!u) throw new Error('app_url_not_configured');
  return u + suffix;
}

async function rawAccountByKey(env, licenseKey) {
  const rows = await tursoQuery(env, `SELECT * FROM accounts WHERE license_key = ?`, [String(licenseKey || '').trim().toUpperCase()]);
  return rows[0] || null;
}

async function handleCheckout(request, env, corsHeaders) {
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'invalid_body' }, corsHeaders, 400); }
  const plan = String(body.plan || ''); const months = Number(body.months);
  if (!PLAN_PRICES[plan] || !(months in PERIOD_DISCOUNT)) return json({ ok: false, error: 'invalid_plan' }, corsHeaders, 400);
  await ensureAccountTables(env);
  const acc = await rawAccountByKey(env, body.licenseKey);
  if (!acc) return json({ ok: false, error: 'no_account' }, corsHeaders, 404);

  const total = priceTotal(plan, months);
  const label = months === 1 ? `Plan ${PLAN_NAMES[plan]} — mensual` : `Plan ${PLAN_NAMES[plan]} — ${months} meses`;
  const meta = { account_id: acc.id, plan, months: String(months) };
  const price_data = { currency: 'mxn', unit_amount: total * 100, product_data: { name: label } };
  const params = {
    mode: months === 1 ? 'subscription' : 'payment',
    locale: 'es',
    allow_promotion_codes: 'true', // códigos de descuento creados en Stripe
    client_reference_id: acc.id,
    success_url: safeReturnUrl(env, body.returnUrl, '?billing=success'),
    cancel_url: safeReturnUrl(env, body.returnUrl, '?billing=cancel'),
    line_items: [{ quantity: 1, price_data }],
    metadata: meta
  };
  if (acc.stripe_customer_id) params.customer = acc.stripe_customer_id; else params.customer_email = acc.email;
  if (months === 1) {
    price_data.recurring = { interval: 'month' };
    params.subscription_data = { metadata: meta };
    params.allowed_payment_method_types = ['card'];
  } else {
    params.allowed_payment_method_types = ['card', 'oxxo'];
    params.payment_intent_data = { metadata: meta };
    if (!acc.stripe_customer_id) params.customer_creation = 'always';
  }
  let session;
  try {
    session = await stripeApi(env, '/v1/checkout/sessions', params);
  } catch (e) {
    // Cliente guardado de otro modo de Stripe (prueba vs. real): se reintenta como cliente nuevo.
    if (params.customer && /No such customer/i.test(String(e.message))) {
      delete params.customer;
      params.customer_email = acc.email;
      if (months !== 1) params.customer_creation = 'always';
      session = await stripeApi(env, '/v1/checkout/sessions', params);
    } else throw e;
  }
  return json({ ok: true, url: session.url, total }, corsHeaders);
}

async function handlePortal(request, env, corsHeaders) {
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'invalid_body' }, corsHeaders, 400); }
  await ensureAccountTables(env);
  const acc = await rawAccountByKey(env, body.licenseKey);
  if (!acc || !acc.stripe_customer_id) return json({ ok: false, error: 'no_billing' }, corsHeaders, 404);
  const session = await stripeApi(env, '/v1/billing_portal/sessions', {
    customer: acc.stripe_customer_id, return_url: safeReturnUrl(env, body.returnUrl, '')
  });
  return json({ ok: true, url: session.url }, corsHeaders);
}

// Firma del webhook: HMAC-SHA256 de "t.cuerpo" con el secreto; tolerancia de 5 minutos.
export async function verifyStripeSignature(rawBody, header, secret, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map(p => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));
  const t = Number(parts.t); const sig = parts.v1;
  if (!t || !sig || Math.abs(now / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`));
  const expected = Array.from(new Uint8Array(mac)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (expected.length !== sig.length) return false;
  let diff = 0; for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

function addMonths(fromMs, months) { const d = new Date(fromMs); d.setUTCMonth(d.getUTCMonth() + months); return d.getTime(); }

async function grantPrepaid(env, accountId, plan, months, customerId) {
  const rows = await tursoQuery(env, `SELECT paid_until FROM accounts WHERE id = ?`, [accountId]);
  if (!rows.length || !PLAN_PRICES[plan] || !(months in PERIOD_DISCOUNT)) return;
  const base = Math.max(Date.now(), rows[0].paid_until ? Date.parse(rows[0].paid_until) : 0); // suma sobre lo ya pagado
  await tursoQuery(env, `UPDATE accounts SET plan = ?, paid_until = ?, canceled_at = NULL, stripe_customer_id = COALESCE(?, stripe_customer_id) WHERE id = ?`,
    [plan, new Date(addMonths(base, months)).toISOString(), customerId || null, accountId]);
}

async function handleStripeWebhook(request, env, corsHeaders) {
  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET))) {
    return json({ ok: false, error: 'bad_signature' }, corsHeaders, 400);
  }
  const event = JSON.parse(raw);
  await ensureAccountTables(env);
  await tursoQuery(env, `CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, created_at TEXT NOT NULL)`);
  const seen = await tursoQuery(env, `SELECT id FROM stripe_events WHERE id = ?`, [event.id]);
  if (seen.length) return json({ ok: true, duplicate: true }, corsHeaders);

  const obj = event.data && event.data.object ? event.data.object : {};
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const meta = obj.metadata || {};
      const accountId = obj.client_reference_id || meta.account_id;
      if (!accountId) break;
      if (obj.customer) await tursoQuery(env, `UPDATE accounts SET stripe_customer_id = ? WHERE id = ?`, [obj.customer, accountId]);
      // Pago único (3/6/12 meses): solo cuando el dinero ya entró (OXXO llega después como async_payment_succeeded).
      if (obj.mode === 'payment' && obj.payment_status === 'paid') await grantPrepaid(env, accountId, meta.plan, Number(meta.months), obj.customer);
      // Suscripción: el acceso lo da invoice.paid; aquí solo se fija el plan elegido.
      if (obj.mode === 'subscription' && PLAN_PRICES[meta.plan]) await tursoQuery(env, `UPDATE accounts SET plan = ? WHERE id = ?`, [meta.plan, accountId]);
      break;
    }
    case 'invoice.paid': {
      if (!obj.customer) break;
      const sub = (obj.subscription_details || (obj.parent && obj.parent.subscription_details) || {}).metadata || {};
      let rows = await tursoQuery(env, `SELECT id, plan FROM accounts WHERE stripe_customer_id = ?`, [obj.customer]);
      // invoice.paid puede llegar antes que checkout.session.completed (aún sin cliente guardado): se busca por la cuenta de la suscripción.
      if (!rows.length && sub.account_id) {
        rows = await tursoQuery(env, `SELECT id, plan FROM accounts WHERE id = ?`, [sub.account_id]);
        if (rows.length) await tursoQuery(env, `UPDATE accounts SET stripe_customer_id = ? WHERE id = ?`, [obj.customer, rows[0].id]);
      }
      // Sin cuenta todavía: se responde error (sin marcar el evento) para que Stripe lo reintente.
      if (!rows.length) return json({ ok: false, error: 'account_not_found_yet' }, corsHeaders, 503);
      const line = obj.lines && obj.lines.data && obj.lines.data[0];
      const periodEnd = line && line.period && line.period.end ? line.period.end * 1000 : 0;
      if (!periodEnd) break;
      const plan = PLAN_PRICES[sub.plan] ? sub.plan : rows[0].plan;
      await tursoQuery(env, `UPDATE accounts SET plan = ?, paid_until = ?, canceled_at = NULL WHERE id = ?`,
        [plan, new Date(periodEnd + SUB_GRACE_DAYS * DAY_MS).toISOString(), rows[0].id]);
      break;
    }
    case 'customer.subscription.deleted': {
      if (obj.customer) await tursoQuery(env, `UPDATE accounts SET canceled_at = ? WHERE stripe_customer_id = ?`, [new Date().toISOString(), obj.customer]);
      break;
    }
    default: break;
  }
  await tursoQuery(env, `INSERT OR IGNORE INTO stripe_events (id, created_at) VALUES (?, ?)`, [event.id, new Date().toISOString()]);
  return json({ ok: true }, corsHeaders);
}


// ═════════════════════ Recordatorios automáticos de cita por correo ═════════════════════
// Corre con el cron del Worker (cada 15 min). Para cada clínica que activó "recordatorios automáticos":
// lee sus citas de Turso (tabla <prefijo>app_settings, clave 'appointments'), envía por correo (Resend) las que
// empiezan en las próximas 24 h y aún no tienen reminderSentAt, y marca esa cita. Solo planes Pro/Clínica
// (o licencias anteriores sin cuenta) con acceso vigente. Las horas de las citas son hora local de la clínica.
const REMINDER_HOURS_BEFORE = 24;
const REMINDER_MAX_PER_CLINIC = 40;      // tope por ejecución (límite de subrequests del plan gratis de Workers)
const REMINDER_SEND_FROM_HOUR = 8;       // no se envía de noche (hora local de la clínica)
const REMINDER_SEND_TO_HOUR = 21;
const REMINDER_PLANS = ['pro', 'clinica'];

function licensePrefix(licenseKey) {
  return 'usr_' + String(licenseKey).trim().toUpperCase().replace(/[^A-Z0-9]/g, '_').toLowerCase() + '_';
}

function tzOffsetMs(utcMs, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(utcMs)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utcMs;
}

// 'YYYY-MM-DDTHH:mm' en hora local de la clínica -> milisegundos UTC
export function clinicLocalToMs(str, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(str || ''));
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return guess - tzOffsetMs(guess - tzOffsetMs(guess, tz), tz);
}

const escHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendReminderEmail(env, to, clinic, appt, tz) {
  const ms = clinicLocalToMs(appt.start, tz);
  const day = new Date(ms).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
  const time = String(appt.start).slice(11, 16);
  const first = escHtml(String(appt.clientName || '').split(' ')[0] || 'Hola');
  const resp = await fetch((env.RESEND_API_BASE || 'https://api.resend.com') + '/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM || 'Skinara <onboarding@resend.dev>',
      to: [to],
      subject: `Recordatorio: tu cita en ${clinic}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;color:#2b2524"><h2 style="margin:0 0 12px">Hola ${first},</h2><p>Te recordamos tu cita en <b>${escHtml(clinic)}</b>:</p><p style="background:#faf7f4;border-radius:12px;padding:14px 16px;margin:14px 0"><b>${escHtml(appt.serviceName || 'Cita')}</b><br>${escHtml(day)} a las ${escHtml(time)}</p><p style="color:#7b706a;font-size:13px">Si no puedes asistir, avísale a ${escHtml(clinic)} con anticipación. ¡Te esperamos!</p></div>`
    })
  });
  return resp.ok;
}

export async function runReminders(env, now = Date.now()) {
  const stats = { clinics: 0, sent: 0, failed: 0, skipped: 0 };
  if (!env.RESEND_API_KEY) return { ...stats, error: 'resend_not_configured' };
  const tz = env.CLINIC_TZ || 'America/Mexico_City';
  const tables = await tursoQuery(env, `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%app_settings'`);

  const accByPrefix = new Map();
  try { for (const a of await tursoQuery(env, `SELECT * FROM accounts`)) accByPrefix.set(licensePrefix(a.license_key), a); } catch (e) { /* sin cuentas aún */ }

  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
  if (hour < REMINDER_SEND_FROM_HOUR || hour >= REMINDER_SEND_TO_HOUR) return { ...stats, skippedNight: true };

  for (const t of tables) {
    const tbl = t.name;
    if (!/^[a-z0-9_]+$/.test(tbl)) continue;
    const prefix = tbl.slice(0, -'app_settings'.length);
    const rows = await tursoQuery(env, `SELECT key, value FROM ${tbl} WHERE key IN ('reminder_settings', 'appointments')`);
    const val = k => { const r = rows.find(x => x.key === k); try { return r && r.value ? JSON.parse(r.value) : null; } catch (e) { return null; } };
    const settings = val('reminder_settings');
    if (!settings || !settings.enabled) continue;

    const acc = accByPrefix.get(prefix);
    if (acc) {
      const access = computeAccess(acc, now);
      if (!REMINDER_PLANS.includes(acc.plan) || access.readOnly || access.locked) { stats.skipped++; continue; }
    }
    const appts = val('appointments');
    if (!Array.isArray(appts)) continue;
    stats.clinics++;

    const horizon = now + REMINDER_HOURS_BEFORE * 3600000;
    const due = appts.filter(a => {
      if (!a || a.reminderSentAt || !['pendiente', 'confirmada'].includes(a.status)) return false;
      if (!a.email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(a.email)) return false;
      const ms = clinicLocalToMs(a.start, tz);
      return ms > now && ms <= horizon;
    }).slice(0, REMINDER_MAX_PER_CLINIC);
    if (!due.length) continue;

    const clinic = String(settings.clinicName || 'tu clínica').slice(0, 80);
    const sentIds = [];
    for (const a of due) {
      try { if (await sendReminderEmail(env, a.email, clinic, a, tz)) { sentIds.push(a.id); stats.sent++; } else stats.failed++; }
      catch (e) { stats.failed++; }
    }
    if (sentIds.length) {
      // Se vuelve a leer justo antes de escribir y solo se marca reminderSentAt: no se pisan ediciones recientes de la app.
      const fresh = await tursoQuery(env, `SELECT value FROM ${tbl} WHERE key = 'appointments'`);
      let list = []; try { list = JSON.parse(fresh[0].value); } catch (e) { list = appts; }
      const stamp = new Date(now).toISOString();
      const merged = list.map(a => sentIds.includes(a.id) ? { ...a, reminderSentAt: stamp } : a);
      await tursoQuery(env, `UPDATE ${tbl} SET value = ?, updated_at = ? WHERE key = 'appointments'`, [JSON.stringify(merged), new Date().toISOString()]);
    }
  }
  return stats;
}


// ═════════════════════ Acceso gratis (solo el dueño) ═════════════════════
// POST /admin/grant con el encabezado X-Admin-Key = secreto ADMIN_KEY del Worker.
// { email, plan: 'esencial'|'pro'|'clinica', months: 1..36 }  -> da acceso sin cobrar (suma a lo ya pagado).
// { email, revoke: true } -> termina el acceso regalado ahora.
function timingSafeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function handleAdminGrant(request, env, corsHeaders) {
  if (!env.ADMIN_KEY || String(env.ADMIN_KEY).length < 16) return json({ ok: false, error: 'admin_not_configured' }, corsHeaders, 503);
  if (!timingSafeEqual(request.headers.get('X-Admin-Key'), env.ADMIN_KEY)) return json({ ok: false, error: 'forbidden' }, corsHeaders, 403);
  let body; try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'invalid_body' }, corsHeaders, 400); }
  const email = normEmail(body.email);
  if (!email) return json({ ok: false, error: 'invalid_email' }, corsHeaders, 400);
  await ensureAccountTables(env);
  let acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE email = ?`, [email]))[0];

  if (body.revoke) {
    if (!acc) return json({ ok: false, error: 'no_account' }, corsHeaders, 404);
    await tursoQuery(env, `UPDATE accounts SET paid_until = ? WHERE id = ?`, [new Date().toISOString(), acc.id]);
    acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE id = ?`, [acc.id]))[0];
    return json({ ok: true, account: computeAccess(acc) }, corsHeaders);
  }

  const plan = String(body.plan || ''); const months = Number(body.months);
  if (!PLAN_PRICES[plan] || !Number.isInteger(months) || months < 1 || months > 36) return json({ ok: false, error: 'invalid_plan_or_months' }, corsHeaders, 400);
  const now = new Date();
  if (!acc) {
    const id = 'A-' + crypto.randomUUID();
    const licenseKey = generateLicenseKey();
    await tursoQuery(env, `INSERT INTO licenses (license_key, paypal_order_id, status, created_at) VALUES (?, ?, 'active', CURRENT_TIMESTAMP)`, [licenseKey, 'acct:' + id]);
    await tursoQuery(env, `INSERT INTO accounts (id, email, license_key, plan, created_at, trial_ends_at) VALUES (?, ?, ?, ?, ?, ?)`, [id, email, licenseKey, plan, now.toISOString(), now.toISOString()]);
    acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE id = ?`, [id]))[0];
  }
  const base = Math.max(now.getTime(), acc.paid_until ? Date.parse(acc.paid_until) : 0);
  await tursoQuery(env, `UPDATE accounts SET plan = ?, paid_until = ?, canceled_at = NULL WHERE id = ?`, [plan, new Date(addMonths(base, months)).toISOString(), acc.id]);
  acc = (await tursoQuery(env, `SELECT * FROM accounts WHERE id = ?`, [acc.id]))[0];
  return json({ ok: true, account: computeAccess(acc) }, corsHeaders);
}
