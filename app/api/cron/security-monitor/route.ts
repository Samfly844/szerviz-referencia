// POST /api/cron/security-monitor  Authorization: Bearer <CRON_SECRET>
// Javasolt futási frekvencia: 15 percenként (Fly.io scheduled machine).
//
// Fly.io config példa (fly.toml vagy fly machines run):
//   [processes]
//   cron = "node -e \"fetch('http://localhost:8080/api/cron/security-monitor', {method:'POST', headers:{Authorization:'Bearer '+process.env.CRON_SECRET}})\""
//   [services.concurrency]
//   cron_schedule = "*/15 * * * *"

import { NextRequest, NextResponse } from 'next/server'
import { requireCronSecret } from '@/lib/cronAuth'
import { tryAcquireCronLock, releaseCronLock, recordCronResult } from '@/lib/cronLock'
import { detectAnomalies } from '@/lib/securityMonitor'
import { dispatchAlerts } from '@/lib/securityAlerts'
import { audit } from '@/lib/audit'
import { logger } from '@/lib/observability/logger'

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('security-monitor')) return NextResponse.json({ skipped: true })

  const start = Date.now()
  let jobStatus: 'ok' | 'error' = 'ok'

  try {
    const alerts = await detectAnomalies()

    for (const alert of alerts) {
      await audit({
        action: 'SECURITY_ALERT',
        entity: 'SecurityEvent',
        entityId: alert.id,
        ip: alert.ip,
        details: {
          severity: alert.severity,
          type: alert.type,
          title: alert.title,
          description: alert.description,
          count: alert.count,
          windowMinutes: alert.windowMinutes,
          userId: alert.userId,
          email: alert.email,
        },
      })
    }

    if (alerts.length > 0) {
      await dispatchAlerts(alerts)
    }

    const critical = alerts.filter(a => a.severity === 'CRITICAL').length
    const high = alerts.filter(a => a.severity === 'HIGH').length

    logger.info('cron.security_monitor.done', {
      durationMs: Date.now() - start,
      alertsTotal: alerts.length,
      critical,
      high,
    })

    return NextResponse.json({
      ok: true,
      alertsTotal: alerts.length,
      critical,
      high,
      durationMs: Date.now() - start,
    })
  } catch (err) {
    jobStatus = 'error'
    logger.error('cron.security_monitor.error', { error: String(err), durationMs: Date.now() - start })
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 })
  } finally {
    await recordCronResult('security-monitor', jobStatus, Date.now() - start)
    await releaseCronLock('security-monitor')
  }
}
