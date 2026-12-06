# Plan de venta: cuentas, prueba de 7 días, suscripción y versiones

Fecha: 2026-12-06. Precios y comisiones son **propuestas/estimaciones**: confirmar en las páginas oficiales y con un contador antes de publicar.

## 1. Suscripción o precio total → suscripción mensual
- La app tiene costos que se repiten (Turso, Cloudflare, mensajes de WhatsApp/correo, soporte, actualizaciones). Un pago único los dejaría sin cubrir para siempre.
- Entrada barata para la cosmetóloga (decide más rápido) e ingreso predecible para ti. La referencia que revisamos (SkinDesk) también cobra mensual con descuento anual.
- Un pago único solo como oferta limitada ("Fundadora vitalicia", cupos acotados) o como prepago anual. Evitar el "para siempre" masivo.

## 2. Versiones (planes)
Separar por **valor** y por **costo variable** (lo que cuesta dinero cada vez que se usa: mensajes y dispositivos).

| | **Esencial** | **Pro** (recomendado) | **Clínica** |
|---|---|---|---|
| Para quién | Cosmetóloga independiente que empieza | Cabina con agenda y clientas recurrentes | Clínica con asistentes |
| Precio mensual sugerido (MXN) | 249 | 399 | 799 |
| Fichas clínicas, expediente, firma, consentimiento | ✓ | ✓ | ✓ |
| Catálogo + fotos, constructor de rutinas, PDF con logo | ✓ | ✓ | ✓ |
| Portal de rutina por enlace, Atlas dermocosmético | ✓ | ✓ | ✓ |
| Dispositivos | 1 | 3 | 6 |
| Agenda, reservas en línea, tablero | — | ✓ | ✓ |
| Pagos y paquetes, recibos PDF | — | ✓ | ✓ |
| Recordatorios automáticos (correo) | — | ✓ | ✓ |
| Recordatorios automáticos WhatsApp (incluidos / mes) | — | 150 | 600 |
| Apego a la rutina y recompra | — | ✓ | ✓ |
| Asistentes con permisos por módulo | — | — | ✓ |
| Marca propia (logo y colores en portal, reservas y PDFs) | — | logo | completa |
| Respaldos automáticos | manual | manual | automáticos |
| Soporte | correo | correo + WhatsApp | prioritario |
| Mensajes extra de WhatsApp | — | paquete de 100 | paquete de 100 |

Regla de cobro de mensajes: WhatsApp utilidad ≈ MX$0.157 c/u (a verificar con Meta) → 150 mensajes ≈ MX$24 de costo; el plan lo absorbe. Los extras se venden en paquetes con margen.

## 3. Descuentos por prepago (3, 6 y 12 meses)
| Periodo | Descuento sugerido | Pro (399) | Nota |
|---|---|---|---|
| Mensual | — | 399 / mes | se cobra solo cada mes (suscripción) |
| 3 meses | 8 % | 1,101 | pago único |
| 6 meses | 15 % | 2,035 | pago único |
| 12 meses | 22 % | 3,735 | pago único; mejor flujo de caja |

Los descuentos son moderados porque hay costo variable (mensajes). Con pago único se puede aceptar tarjeta y OXXO; con suscripción mensual, tarjeta.

## 4. Prueba gratuita de 7 días
- Registro con correo (código de acceso por correo, sin contraseña) → entra con **Pro completo** 7 días, **sin tarjeta**.
- Aviso a los días 5, 6 y 7 (correo): "Tu prueba termina pronto". Al terminar → pantalla "Elige tu plan".
- Sin pago: **modo solo lectura** 30 días (puede ver y exportar sus datos; no crear). Nunca borrar de golpe: genera confianza y recuperas ventas.
- Anti-abuso: una prueba por correo, por teléfono y por dispositivo (ya existe `deviceId`).
- Alternativa que convierte más pero registra menos: pedir tarjeta desde el inicio. Para empezar, sin tarjeta.

## 5. Cobro: qué usar en México
| Opción | Sirve para | Notas verificadas |
|---|---|---|
| **Stripe Billing + Checkout** (recomendada) | Suscripción mensual con tarjeta y prepagos 3/6/12 meses | Página de precios de Stripe México: Billing ≈ 0.7 % del volumen (sin IVA). OXXO **no** funciona con Billing recurrente; sí en pagos únicos (prepagos). Comisión por tarjeta: no la pude confirmar; revisar stripe.com/es-mx/pricing. |
| PayPal (ya lo tienes) | Alternativa para quien lo prefiera | Comisión nacional ≈ 3.65 % + fija en el tramo 50 mil–250 mil MXN/mes (el tramo inicial y la fija no aparecieron). |
| Mercado Pago | Posible tercer método | No pude verificar sus tarifas de suscripciones. |

Recomendación: Stripe como principal; mantener PayPal como secundario en el periodo de transición.

## 6. Cómo construirlo (técnico, en el stack actual)
**Cuentas**
- Tabla `accounts` en Turso: `id, email, created_at, trial_ends_at, plan, status (trial|active|past_due|canceled|read_only), paid_until, stripe_customer_id, devices_max`.
- Acceso por **código de un solo uso enviado por correo** (Worker + Resend, mismo que las alertas): sin contraseñas que custodiar. Opcional después: Google.
- El Worker de licencias evoluciona: en lugar de "clave", la sesión de la cuenta devuelve `entitlements` (plan + banderas) y `paid_until`.

**Planes en la app**
- Un archivo `plans.ts` con la tabla de banderas por plan (`agenda`, `finanzas`, `reminders`, `assistants`, `brandKit`, `maxDevices`, `waQuota`).
- `canUseModule()` (ya existe para asistentes) consulta también el plan; los módulos bloqueados muestran una tarjeta "Disponible en Pro" con botón de mejora (en vez de ocultarse).

**Pagos**
- Botón "Elegir plan" → Worker crea sesión de Stripe Checkout (suscripción mensual o pago único 3/6/12).
- **Webhook** de Stripe → Worker actualiza `status`, `paid_until`, plan. La app solo lee `entitlements`; nunca confía en el navegador.
- Portal de cliente de Stripe para cambiar tarjeta, cancelar y descargar recibos.

**Migración**
- Las claves actuales siguen funcionando como plan "Legado" equivalente a Pro (tus clientas actuales no se rompen) y la clave maestra queda como acceso de pruebas.

**Legal y fiscal (consultar con un contador/abogado)**
- Alta ante el SAT para facturar; clientes B2B pedirán CFDI (Stripe no lo emite: servicio como Facturapi).
- Términos y condiciones, aviso de privacidad (LFPDPPP), política de cancelación y reembolsos.
- Los precios al público en México normalmente se muestran con IVA incluido: confirmar cómo mostrarlos.

## 7. Orden de trabajo y esfuerzo aproximado
1. **Cuentas + prueba de 7 días + modo lectura** (3–4 días): registro por código, tabla de cuentas, `entitlements`, pantalla de fin de prueba.
2. **Planes y bloqueos en la app** (2–3 días): `plans.ts`, tarjetas "Disponible en Pro", límites de dispositivos.
3. **Stripe** (3–4 días): Checkout, webhook, portal, prepagos 3/6/12.
4. **Alertas automáticas** (ver docs/PLAN-ALERTAS-AUTOMATICAS.md) y cuota de WhatsApp por plan.
5. **Página de precios** en la landing (`?landing`) con el selector Mensual / 3 / 6 / 12 meses.
6. Lanzamiento con "Fundadora" (cupos limitados, −25 % de por vida) para las primeras clientas.

## 8. Lo que necesito de ti para empezar
- Confirmar nombres y precios de los planes (puedes cambiar los sugeridos).
- Cuenta de Stripe (verificación de identidad) y de Resend; dominio.
- Decidir si el modo "solo lectura" tras la prueba dura 30 días.

## 9. Precios definidos (2026-12-06, en `src/plans.ts`)
Más bajos que la referencia (SkinDesk 297 / 447 / 897) para entrar competitivos; el costo variable por clienta es de pocos pesos (hosting + mensajes).

| Plan | Mensual | 3 meses (-8%) | 6 meses (-15%) | 12 meses (-22%) |
|---|---|---|---|---|
| Esencial (1 dispositivo) | $149 | $411 | $761 | $1,395 |
| Pro (3 dispositivos, agenda, pagos, tablero) | $299 | $825 | $1,527 | $2,799 |
| Clínica (6 dispositivos, asistentes) | $599 | $1,653 | $3,058 | $5,607 |

Pendiente: confirmar IVA incluido con contador; los recordatorios automáticos se anuncian como "próximamente".
