# Configurar cobros (Stripe) y correo (Resend)

El código ya está hecho y probado con un Stripe simulado (`node scripts/test-billing.mjs`). Falta tu cuenta real.

## 1. Cuentas
1. **Stripe** (stripe.com/mx): crea la cuenta y completa la verificación de identidad. Empieza en **modo de prueba** (llaves `sk_test_...`).
2. **Resend** (resend.com): crea cuenta, verifica tu dominio (o usa `onboarding@resend.dev` solo para probar a tu propio correo).

## 2. Stripe
- En *Developers → Webhooks → Add endpoint*: URL `https://<tu-worker>.workers.dev/stripe/webhook`. Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.deleted`. Copia el *Signing secret* (`whsec_...`).
- En *Settings → Payments*: activa **tarjetas** y **OXXO** (OXXO solo aplica a los pagos únicos de 3/6/12 meses).
- En *Settings → Billing → Customer portal*: actívalo (cambiar tarjeta, cancelar, recibos).

## 3. Worker (Cloudflare) — secretos y variables
```powershell
npx wrangler secret put STRIPE_SECRET_KEY        # sk_test_... (luego sk_live_...)
npx wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_...
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put CODE_SECRET              # cualquier texto largo y aleatorio
```
Variables (no secretas): `APP_URL` = dirección pública de la app terminada en `/` (p. ej. `https://TU-USUARIO.github.io/cosmetology/`), `MAIL_FROM` = `Nombre <acceso@tudominio.com>`.
**No** pongas `DEV_RETURN_CODE` en producción.

## 4. Orden de despliegue
1. Desplegar el Worker nuevo (`cloudflare-worker/license-worker.js`) con los secretos.
2. Probar en modo de prueba con la tarjeta `4242 4242 4242 4242`.
3. Hacer push de la app.
4. Pasar a llaves `live` solo cuando todo funcione.

## Cómo funciona
- El precio se calcula **en el Worker** (`PLAN_PRICES` y `PERIOD_DISCOUNT`); deben coincidir con `src/plans.ts`. Si cambias precios, cambia ambos.
- Mensual = suscripción (tarjeta). 3/6/12 meses = pago único (tarjeta u OXXO) que se suma al tiempo ya pagado.
- El acceso lo da el webhook (firma HMAC verificada, eventos idempotentes); el navegador nunca decide.
- Suscripción cancelada: conserva el acceso hasta el fin del periodo pagado (+2 días de margen para reintentos).
- Una cuenta sin pago ni prueba queda en solo lectura (puede entrar, ver y pagar).

## Pendiente fuera del código
Facturación CFDI (SAT), términos y condiciones, aviso de privacidad y política de reembolsos; confirmar IVA incluido con un contador.
