// POST /api/admin/webhooks/create-jira-ticket
// AlertManager → Next.js → Jira REST API v3
//
// Auth: Authorization: Bearer <CRON_SECRET>
// Env vars szükségesek:
//   JIRA_BASE_URL      → https://yourcompany.atlassian.net
//   JIRA_TOKEN         → base64(email:api_token)
//   JIRA_PROJECT_KEY   → pl. "SOC" (Jira projekt kulcs)
//
// AlertManager config-ban:
//   webhook_configs:
//     - url: "https://szerviz-videocheck.fly.dev/api/admin/webhooks/create-jira-ticket"
//       send_resolved: false
//       http_config:
//         authorization:
//           type: Bearer
//           credentials: <CRON_SECRET>

import { NextRequest, NextResponse } from 'next/server'
import { requireCronSecret } from '@/lib/cronAuth'
import { logger } from '@/lib/observability/logger'

// AlertManager webhook payload struktúra (v4)
interface AmAlert {
  status: 'firing' | 'resolved'
  labels: Record<string, string>
  annotations: Record<string, string>
  startsAt: string
  endsAt: string
  fingerprint: string
  generatorURL: string
}

interface AmPayload {
  version: string
  status: 'firing' | 'resolved'
  groupLabels: Record<string, string>
  commonLabels: Record<string, string>
  commonAnnotations: Record<string, string>
  alerts: AmAlert[]
  receiver: string
  externalURL: string
}

// Severity → Jira priority
function jirapriority(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL': return 'Highest'
    case 'HIGH':     return 'High'
    case 'MEDIUM':   return 'Medium'
    default:         return 'Low'
  }
}

// Severity → Jira issue type
function jiraIssueType(severity: string): string {
  return severity.toUpperCase() === 'CRITICAL' ? 'Incident' : 'Bug'
}

async function createJiraIssue(params: {
  alertName: string
  severity: string
  summary: string
  description: string
  runbookUrl: string
  environment: string
  startedAt: string
}): Promise<{ key: string; url: string }> {
  const base = process.env.JIRA_BASE_URL
  const token = process.env.JIRA_TOKEN
  const project = process.env.JIRA_PROJECT_KEY ?? 'SOC'

  if (!base || !token) {
    throw new Error('JIRA_BASE_URL vagy JIRA_TOKEN nincs konfigurálva')
  }

  const title = `[${params.severity.toUpperCase()}] ${params.alertName} — Szerviz SaaS`

  const body = {
    fields: {
      project: { key: project },
      summary: title,
      description: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: params.summary }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '\n' + params.description }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Dashboard: ' },
              {
                type: 'inlineCard',
                attrs: { url: params.runbookUrl },
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `Environment: ${params.environment}` },
            ],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `Detected at: ${params.startedAt}` },
            ],
          },
        ],
      },
      issuetype: { name: jiraIssueType(params.severity) },
      priority: { name: jirapriority(params.severity) },
      labels: ['security', 'auto-created', params.severity.toLowerCase(), 'szerviz-saas'],
    },
  }

  const res = await fetch(`${base}/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Jira API hiba ${res.status}: ${text.slice(0, 200)}`)
  }

  const data = (await res.json()) as { id: string; key: string; self: string }
  const url = `${base}/browse/${data.key}`
  return { key: data.key, url }
}

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied

  // Ha Jira nincs konfigurálva, jelezzük de ne hibaként
  if (!process.env.JIRA_BASE_URL || !process.env.JIRA_TOKEN) {
    return NextResponse.json(
      { ok: false, skipped: true, reason: 'JIRA_BASE_URL vagy JIRA_TOKEN nincs beállítva' },
      { status: 501 },
    )
  }

  let payload: AmPayload
  try {
    payload = (await req.json()) as AmPayload
  } catch {
    return NextResponse.json({ error: 'Érvénytelen JSON payload' }, { status: 400 })
  }

  // Csak firing alert-ekre hozzunk létre ticket-et
  if (payload.status !== 'firing') {
    return NextResponse.json({ ok: true, skipped: true, reason: 'resolved — nincs ticket létrehozás' })
  }

  const firingAlerts = payload.alerts.filter(a => a.status === 'firing')
  if (firingAlerts.length === 0) {
    return NextResponse.json({ ok: true, skipped: true, reason: 'nincs aktív riasztás' })
  }

  // Egy ticket a teljes csoportra (az első riasztás adatait használjuk)
  const firstAlert = firingAlerts[0]
  const severity = payload.commonLabels.severity ?? firstAlert.labels.severity ?? 'high'
  const alertName = payload.groupLabels.alertname ?? payload.commonLabels.alertname ?? 'SecurityAlert'
  const summary = payload.commonAnnotations.summary ?? firstAlert.annotations.summary ?? alertName
  const description = payload.commonAnnotations.description ?? firstAlert.annotations.description ?? ''
  const runbookUrl = payload.commonAnnotations.runbook_url
    ?? firstAlert.annotations.runbook_url
    ?? 'https://szerviz-videocheck.fly.dev/admin/security'
  const environment = payload.commonLabels.environment ?? 'prod'

  try {
    const ticket = await createJiraIssue({
      alertName,
      severity,
      summary,
      description,
      runbookUrl,
      environment,
      startedAt: firstAlert.startsAt,
    })

    logger.info('webhook.jira_ticket_created', {
      key: ticket.key,
      url: ticket.url,
      alertName,
      severity,
      firingCount: firingAlerts.length,
    })

    return NextResponse.json({
      ok: true,
      ticket: { key: ticket.key, url: ticket.url },
      alertName,
      severity,
      firingAlerts: firingAlerts.length,
    })
  } catch (err) {
    logger.error('webhook.jira_ticket_failed', { error: String(err), alertName, severity })
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 })
  }
}
