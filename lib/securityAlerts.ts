import { sendGenericEmail } from './email'
import { logger } from './observability/logger'
import { toSiemEvent, type SecurityAlert, type AlertSeverity } from './securityMonitor'

const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'szerviz-api'
const ALERT_EMAIL = process.env.SECURITY_ALERT_EMAIL
const SIEM_WEBHOOK_URL = process.env.SIEM_WEBHOOK_URL
const SIEM_WEBHOOK_TOKEN = process.env.SIEM_WEBHOOK_TOKEN

const SEVERITY_HU: Record<AlertSeverity, string> = {
  CRITICAL: 'KRITIKUS',
  HIGH: 'MAGAS',
  MEDIUM: 'KÖZEPES',
  LOW: 'ALACSONY',
}

const SEVERITY_COLOR: Record<AlertSeverity, string> = {
  CRITICAL: '#dc2626',
  HIGH: '#d97706',
  MEDIUM: '#2563eb',
  LOW: '#16a34a',
}

const SEVERITY_BG: Record<AlertSeverity, string> = {
  CRITICAL: '#fee2e2',
  HIGH: '#fef3c7',
  MEDIUM: '#dbeafe',
  LOW: '#f0fdf4',
}

export async function dispatchAlerts(alerts: SecurityAlert[]): Promise<void> {
  if (alerts.length === 0) return

  const urgent = alerts.filter(a => a.severity === 'CRITICAL' || a.severity === 'HIGH')

  const tasks: Promise<unknown>[] = []

  if (urgent.length > 0 && ALERT_EMAIL) {
    tasks.push(sendAlertEmail(urgent, alerts.length))
  }

  if (SIEM_WEBHOOK_URL) {
    tasks.push(pushToSiem(alerts))
  }

  await Promise.allSettled(tasks)
}

async function sendAlertEmail(urgent: SecurityAlert[], totalCount: number): Promise<void> {
  if (!ALERT_EMAIL) return

  const hasCritical = urgent.some(a => a.severity === 'CRITICAL')
  const subject = hasCritical
    ? `[KRITIKUS BIZTONSÁGI RIASZTÁS] ${urgent.filter(a => a.severity === 'CRITICAL').length} kritikus esemény — ${new Date().toLocaleString('hu-HU')}`
    : `[BIZTONSÁGI FIGYELMEZTETÉS] ${urgent.length} magas prioritású esemény — ${new Date().toLocaleString('hu-HU')}`

  const rows = urgent.map(a => `
    <tr>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;white-space:nowrap;">
        <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;background:${SEVERITY_BG[a.severity]};color:${SEVERITY_COLOR[a.severity]};">
          ${SEVERITY_HU[a.severity]}
        </span>
      </td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;font-size:14px;">${escHtml(a.title)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;">${escHtml(a.description)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#94a3b8;font-size:12px;white-space:nowrap;">${a.ip ?? '—'}</td>
    </tr>
  `).join('')

  const html = `<!DOCTYPE html>
<html lang="hu">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;padding:20px;background:#f8fafc;font-family:Arial,sans-serif;}
  .wrap{max-width:720px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.1);}
  table{width:100%;border-collapse:collapse;}
  th{padding:8px 12px;text-align:left;font-size:11px;color:#94a3b8;font-weight:600;letter-spacing:.5px;text-transform:uppercase;background:#f8fafc;}
</style></head>
<body>
<div class="wrap">
  <div style="background:#1e293b;padding:24px 32px;">
    <p style="margin:0 0 4px;font-size:22px;color:#fff;font-weight:700;">🚨 Biztonsági Riasztás</p>
    <p style="margin:0;color:#94a3b8;font-size:13px;">${escHtml(SERVICE_NAME)} &bull; ${new Date().toLocaleString('hu-HU')} &bull; ${totalCount} anomália detektálva</p>
  </div>
  <div style="padding:24px 32px;">
    <p style="margin:0 0 16px;color:#475569;font-size:14px;">A biztonsági monitor az alábbi kritikus/magas súlyosságú anomáliákat észlelte:</p>
    <table>
      <thead>
        <tr><th>SÚLYOSSÁG</th><th>TÍPUS</th><th>LEÍRÁS</th><th>IP</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="margin-top:24px;padding:16px 20px;background:#fff8f0;border:1px solid #fed7aa;border-radius:8px;">
      <p style="margin:0 0 8px;font-size:13px;color:#92400e;font-weight:700;">Azonnali teendők:</p>
      <ol style="margin:0;padding-left:20px;font-size:13px;color:#92400e;line-height:1.8;">
        <li>Ellenőrizze az Admin Audit Naplót a részletekért (<code>/admin/audit</code>)</li>
        <li>Admin Biztonság irányítópulton tekintse át az érintett IP-ket (<code>/admin/security</code>)</li>
        <li>CRITICAL eseménynél: fontolja meg az IP tűzfal-blokkolását Fly.io-n</li>
        <li>Dokumentálja az incidenst az incidenskezelési folyamat szerint</li>
      </ol>
    </div>
  </div>
  <div style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;text-align:center;">
    Szerviz VideoCheck — Automatikus biztonsági monitor &bull; ${escHtml(SERVICE_NAME)}
  </div>
</div>
</body></html>`

  try {
    await sendGenericEmail('security_alert', ALERT_EMAIL, subject, html)
    logger.info('security.alert_email_sent', { to: ALERT_EMAIL, count: urgent.length })
  } catch (err) {
    logger.error('security.alert_email_failed', { error: String(err) })
  }
}

async function pushToSiem(alerts: SecurityAlert[]): Promise<void> {
  if (!SIEM_WEBHOOK_URL) return

  const events = alerts.map(a => toSiemEvent(a, SERVICE_NAME))

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (SIEM_WEBHOOK_TOKEN) headers['Authorization'] = `Bearer ${SIEM_WEBHOOK_TOKEN}`

    const res = await fetch(SIEM_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ events }),
      signal: AbortSignal.timeout(10_000),
    })

    if (!res.ok) {
      logger.warn('security.siem_webhook_failed', { status: res.status })
    } else {
      logger.info('security.siem_webhook_sent', { count: events.length })
    }
  } catch (err) {
    logger.error('security.siem_webhook_error', { error: String(err) })
  }
}

function escHtml(s: string | null | undefined): string {
  if (!s) return ''
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
