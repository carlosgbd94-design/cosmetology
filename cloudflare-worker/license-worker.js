export default {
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
  if (account && account.locked) {
    return new Response(JSON.stringify({ valid: false, reason: 'account_locked', account }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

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
    maxDevices: (PLAN_LIMITS[acc.plan] || PLAN_LIMITS.pro).maxDevices
  };
}

async function accountForLicense(env, licenseKey) {
  const rows = await tursoQuery(env, `SELECT * FROM accounts WHERE license_key = ?`, [licenseKey]);
  return rows.length ? computeAccess(rows[0]) : null;
}

async function sendCodeEmail(env, email, code) {
  if (!env.RESEND_API_KEY) return false;
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM || 'Acceso <onboarding@resend.dev>',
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
  if (access.locked) return json({ ok: false, error: 'account_locked', account: access }, corsHeaders, 402);

  const deviceCheck = await registerDevice(env, acc.license_key, deviceId, access.maxDevices);
  if (!deviceCheck.ok) return json({ ok: false, error: 'device_limit', devices: { used: deviceCheck.used, max: deviceCheck.max } }, corsHeaders, 403);
  const devices = deviceCheck.used != null ? { used: deviceCheck.used, max: deviceCheck.max } : undefined;
  return json({ ok: true, isNew, trialDenied, licenseKey: acc.license_key, account: access, devices }, corsHeaders);
}
