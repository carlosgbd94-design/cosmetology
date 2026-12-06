# Recordatorios automáticos por correo (Fase 1)

Hecho y probado (`node scripts/test-reminders.mjs`, con Turso y Resend simulados). El WhatsApp automático (Fase 2) sigue pendiente de Meta: ver `PLAN-ALERTAS-AUTOMATICAS.md`.

## Cómo funciona
- En **Agenda → Recordatorios** la cosmetóloga activa "Enviar recordatorios por correo automáticamente". Se guarda como ajuste sincronizado (`reminder_settings`).
- El Worker corre cada 15 min (cron). Por cada clínica con el interruptor activo envía, por Resend, un correo a las citas **pendientes o confirmadas con correo** que empiezan en las próximas 24 h, entre 8:00 y 21:00 hora local, y les pone `reminderSentAt` (no se repite).
- Solo planes **Pro y Clínica** con acceso vigente (prueba o pago). Esencial, solo lectura y bloqueadas no envían. Licencias anteriores (sin cuenta) sí.
- Las horas de las citas son hora local de la clínica; el Worker las interpreta con `CLINIC_TZ` (por defecto `America/Mexico_City`).

## Para activarlo en producción
1. Secretos/variables del Worker: `RESEND_API_KEY`, `MAIL_FROM` (con tu dominio verificado en Resend, p. ej. `Skinara <hola@skinara.mx>`), opcional `CLINIC_TZ`.
2. Agregar el cron al Worker: en el dashboard de Cloudflare → Worker → Settings → Triggers → Cron: `*/15 * * * *` (o `crons = ["*/15 * * * *"]` en `wrangler.toml`).
3. Límites: plan gratis de Workers = 50 subrequests por ejecución; con muchas clínicas conviene el plan de pago (5 USD/mes). El Worker limita a 40 correos por clínica por ejecución.
4. Aviso de privacidad: los correos y nombres de clientas viajan a Resend.

## Limitaciones conocidas
- Un solo recordatorio (24 h antes). No hay botón de confirmar/reagendar en el correo todavía.
- Si la app edita la misma cita al mismo tiempo que el Worker marca el envío, gana la última escritura (el Worker relee antes de escribir para minimizarlo).
