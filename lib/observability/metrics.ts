// Prometheus text format metrikák – on-demand számítva az AuditLog-ból.
// Nincs in-memory state: multi-worker Fly.io környezetben az egyes worker-ek
// különböző counter értékeket látnának. Az adatbázis az egyetlen igazságforrás.

import prisma from '@/lib/prisma'
import { getUncaughtErrorCounts } from './httpErrorCounter'
import { getCronResults, getLimitGaugeSnapshot } from '@/lib/cronLock'

interface LabeledValue {
  labels: Record<string, string>
  value: number
}

function since(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000)
}

function promLine(name: string, lv: LabeledValue): string {
  const parts = Object.entries(lv.labels).map(
    ([k, v]) => `${k}="${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`,
  )
  const labelStr = parts.length > 0 ? `{${parts.join(',')}}` : ''
  return `${name}${labelStr} ${lv.value}`
}

function renderBlock(
  name: string,
  help: string,
  type: 'counter' | 'gauge',
  values: LabeledValue[],
): string {
  if (values.length === 0) return `# HELP ${name} ${help}\n# TYPE ${name} ${type}\n${name} 0`
  return [
    `# HELP ${name} ${help}`,
    `# TYPE ${name} ${type}`,
    ...values.map(v => promLine(name, v)),
  ].join('\n')
}

export async function collectMetrics(): Promise<string> {
  const w24h = since(24 * 60)
  const w1h = since(60)

  const [
    authByAction,
    adminAuthByAction,
    permDenials24h,
    rateLimitBreaches24h,
    jwtViolations24h,
    tenantViolations24h,
    securityAlerts24h,
    auditTotal24h,
    loginFails1h,
    activeUsers24h,
    cronResults,
    limitGauge,
  ] = await Promise.all([
    prisma.auditLog.groupBy({
      by: ['action'],
      where: { action: { in: ['LOGIN', 'LOGIN_FAIL'] }, createdAt: { gte: w24h } },
      _count: { id: true },
    }),
    prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        action: { in: ['ADMIN_LOGIN', 'ADMIN_LOGIN_FAIL', 'ADMIN_OTP_FAIL', 'ADMIN_OTP_VERIFIED'] },
        createdAt: { gte: w24h },
      },
      _count: { id: true },
    }),
    prisma.auditLog.count({ where: { action: 'PERMISSION_DENY', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'RATE_LIMIT_BREACH', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'JWT_VIOLATION', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'TENANT_ISOLATION_VIOLATION', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'SECURITY_ALERT', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: w1h } } }),
    // Egyedi aktív userId-k az elmúlt 24h-ban
    prisma.auditLog.groupBy({
      by: ['userId'],
      where: { action: 'LOGIN', createdAt: { gte: w24h }, userId: { not: null } },
      _count: { id: true },
    }),
    // 3B (ws2-coverage-audit.md): cron-eredmények — O(1) `SystemFlag`-olvasás, NEM
    // a cronok újrafuttatása scrape-nél.
    getCronResults(),
    // 3C: napi snapshot a limit-warnings cronból — O(1), NEM getWorkshopUsage() élőben.
    getLimitGaugeSnapshot(),
  ])

  // 3A: in-memory crash-számláló (nem DB-forrás, lásd httpErrorCounter.ts fejléc-komment).
  const uncaughtErrors = getUncaughtErrorCounts()

  const blocks: string[] = [
    renderBlock(
      'security_auth_events_total',
      'Authentication events in the last 24h by action',
      'counter',
      authByAction.map(r => ({ labels: { action: r.action }, value: r._count.id })),
    ),
    renderBlock(
      'security_admin_auth_events_total',
      'Admin authentication events in the last 24h by action',
      'counter',
      adminAuthByAction.map(r => ({ labels: { action: r.action }, value: r._count.id })),
    ),
    renderBlock(
      'security_permission_denials_total',
      'Total PERMISSION_DENY events in the last 24h',
      'counter',
      [{ labels: {}, value: permDenials24h }],
    ),
    renderBlock(
      'security_rate_limit_breaches_total',
      'Total RATE_LIMIT_BREACH events in the last 24h',
      'counter',
      [{ labels: {}, value: rateLimitBreaches24h }],
    ),
    renderBlock(
      'security_jwt_violations_total',
      'JWT token violation events in the last 24h',
      'counter',
      [{ labels: {}, value: jwtViolations24h }],
    ),
    renderBlock(
      'security_tenant_isolation_violations_total',
      'Tenant isolation violation events in the last 24h',
      'counter',
      [{ labels: {}, value: tenantViolations24h }],
    ),
    renderBlock(
      'security_alerts_fired_total',
      'Security monitor alerts fired in the last 24h',
      'counter',
      [{ labels: {}, value: securityAlerts24h }],
    ),
    renderBlock(
      'security_audit_events_total',
      'Total audit log entries in the last 24h',
      'counter',
      [{ labels: {}, value: auditTotal24h }],
    ),
    renderBlock(
      'security_login_fails_1h',
      'Failed login attempts in the last 1h (brute force indicator)',
      'gauge',
      [{ labels: {}, value: loginFails1h }],
    ),
    renderBlock(
      'security_active_users_24h',
      'Unique users who logged in during the last 24h',
      'gauge',
      [{ labels: {}, value: activeUsers24h.length }],
    ),
    renderBlock(
      'http_uncaught_errors_total',
      'Uncaught server errors captured by the Next.js onRequestError hook (crash-rate, not full 5xx-rate)',
      'counter',
      uncaughtErrors.map(e => ({ labels: { runtime: e.runtime }, value: e.count })),
    ),
    renderBlock(
      'cron_job_last_run_timestamp_seconds',
      'Unix timestamp (seconds) of the last completed run per cron job',
      'gauge',
      cronResults.map(r => ({ labels: { job: r.job }, value: Math.floor(new Date(r.finishedAt).getTime() / 1000) })),
    ),
    renderBlock(
      'cron_job_last_status',
      'Last cron job outcome (1 = this status, 0 = otherwise) per job/status label pair',
      'gauge',
      cronResults.map(r => ({ labels: { job: r.job, status: r.status }, value: 1 })),
    ),
    renderBlock(
      'cron_job_last_duration_ms',
      'Duration (ms) of the last completed run per cron job',
      'gauge',
      cronResults.map(r => ({ labels: { job: r.job }, value: r.durationMs })),
    ),
    renderBlock(
      'workshops_near_plan_limit',
      'Workshops at/near their plan resource limit (warning: 80-99%, critical: >=100%), from the daily limit-warnings cron snapshot',
      'gauge',
      limitGauge
        ? (['users', 'videos', 'storage'] as const).flatMap(resource => [
            { labels: { resource, severity: 'warning' }, value: limitGauge.warning[resource] },
            { labels: { resource, severity: 'critical' }, value: limitGauge.critical[resource] },
          ])
        : [],
    ),
  ]

  return blocks.join('\n\n') + '\n'
}
