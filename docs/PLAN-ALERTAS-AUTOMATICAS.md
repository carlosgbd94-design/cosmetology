# Plan: alertas automáticas por correo y WhatsApp

Estado actual (2026-12-06): los recordatorios son **semiautomáticos** (la cosmetóloga pulsa WhatsApp / Correo en Agenda → Recordatorios). Para que salgan solos hace falta un proceso en servidor que corra aunque la app esté cerrada.

## Arquitectura propuesta

```
Cloudflare Worker (cron cada 15 min)
   ├─ lee citas/clientes en Turso (misma tabla de ajustes sincronizados: appointments, patient_contacts)
   ├─ elige las que caen en la ventana (24 h antes y 2 h antes) y no tienen reminderSentAt
   ├─ correo  → API de Resend (o Brevo/SendGrid)
   ├─ WhatsApp → WhatsApp Cloud API de Meta (plantilla aprobada)
   └─ marca reminderSentAt / registra errores (y avisa a Discord si falla un lote)
```
- Ya existe `cloudflare-worker/license-worker.js` (licencias): se puede añadir un segundo Worker `reminders-worker.js` con su `wrangler.toml` y `[triggers] crons = ["*/15 * * * *"]`.
- Multi-clínica: el Worker agrupa por prefijo de licencia y usa el nombre/teléfono de remitente de cada clínica.
- Las alertas de cumpleaños y de "rutina nueva / recompra" usan el mismo motor con otras plantillas.

## Costos (estimados; confirmar en las páginas oficiales antes de contratar)

| Pieza | Plan inicial | Costo |
|---|---|---|
| Cloudflare Workers + cron | Free: 100,000 solicitudes/día, 5 cron triggers por cuenta, 10 ms de CPU, 50 subrequests por ejecución. Paid: 5 USD/mes | 0 – 5 USD/mes |
| Correo (Resend) | Free: 3,000 correos/mes, tope 100/día. Pro: 20 USD/mes por 50,000 | 0 – 20 USD/mes |
| WhatsApp Cloud API (Meta) | Se cobra por mensaje de plantilla. Utilidad (recordatorios) en México ≈ MX$0.157 por mensaje desde 2026-10-01 según agregadores (la lista oficial de Meta no la pude abrir; verificar). Marketing ≈ MX$0.73 por mensaje. | por uso |
| Dominio propio (necesario para que el correo no caiga en spam: SPF/DKIM) | .com / .mx | ≈ 12–25 USD/año (verificar al comprar) |
| Proveedor intermediario de WhatsApp (opcional: Twilio, 360dialog, etc.) | Simplifica la alta pero cobra comisión extra por mensaje | variable |

Ejemplo por clínica: 20 citas al día × 30 días = 600 citas/mes.
- Un recordatorio por cita en WhatsApp ≈ 600 × 0.157 ≈ **MX$94/mes**; con dos recordatorios (24 h y 2 h) ≈ MX$188/mes.
- Correo: 600–1,200/mes cabe en el plan gratis de Resend (si no pasan de 100 al día).
- Infraestructura compartida: 0–5 USD/mes total para todas las clínicas hasta que crezca el volumen.
- Para vender el servicio: cobrar un plan que cubra ese consumo (o un tope de mensajes incluidos) con margen.

## Procedimiento por fases

**Fase 0 · Requisitos (tú, 1–2 semanas por verificación de Meta)**
1. Comprar dominio (p. ej. el del nombre nuevo) y apuntarlo a Cloudflare.
2. Crear cuenta de Meta Business y verificar la empresa (documentos fiscales).
3. Registrar un número **dedicado** para WhatsApp Business API (no puede estar activo en la app de WhatsApp normal).
4. Crear plantillas (categoría *utilidad*) y esperarlas aprobadas: `recordatorio_cita`, `confirmacion_cita`, `cumple`, `rutina_nueva`.
5. Crear cuenta de Resend, verificar el dominio (registros SPF, DKIM, DMARC) y sacar la API key.

**Fase 1 · Correo automático (1–2 días de trabajo, sin esperar a Meta)**
1. Worker `reminders-worker` con cron cada 15 min + secretos (`wrangler secret put RESEND_KEY`, credenciales de Turso).
2. Lectura de citas en ventana, envío, marca `reminderSentAt`, reintentos y registro de errores.
3. En la app: interruptor "Recordatorios automáticos" y horas de aviso (24 h / 2 h) en Servicios y horarios.
4. Plantilla de correo con el diseño de la marca (logo, botón "Confirmar / Reagendar").

**Fase 2 · WhatsApp automático (cuando Meta apruebe)**
1. Mismo Worker, segundo canal con la Cloud API y las plantillas aprobadas.
2. Respuestas de la clienta ("confirmo" / "reagendar") por webhook → actualiza el estado de la cita.
3. Reglas: no enviar fuera de 9:00–20:00, no duplicar canales si ya confirmó.

**Fase 3 · Legal y calidad**
- Consentimiento explícito (opt-in) de la clienta para recibir mensajes y forma de darse de baja (LFPDPPP en México y política de WhatsApp).
- Pruebas con tu número y correo antes de abrir a clientas reales, panel de "mensajes enviados / fallidos".

## Riesgos
- Meta puede rechazar plantillas o tardar en verificar la empresa.
- Cambios de tarifas de Meta: revisar el costo cada trimestre.
- No usar librerías no oficiales de WhatsApp: se arriesga el bloqueo del número.
- Los datos de contacto viajan a Resend/Meta: mencionarlo en el aviso de privacidad.
