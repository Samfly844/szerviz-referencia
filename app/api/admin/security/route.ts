// GET /api/admin/security — Admin biztonsági irányítópult adatai
// Csak SUPERADMIN session-nel érhető el.

import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

function since(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000)
}

function parseSeverity(details: string | null): string {
  if (!details) return 'UNKNOWN'
  try {
    return (JSON.parse(details) as { severity?: string }).severity ?? 'UNKNOWN'
  } catch {
    return 'UNKNOWN'
  }
}

export async function GET() {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const w7d = since(7 * 24 * 60)
  const w24h = since(24 * 60)
  const w1h = since(60)

  const SECURITY_ACTIONS = [
    'JWT_VIOLATION',
    'TENANT_ISOLATION_VIOLATION',
    'RATE_LIMIT_BREACH',
    'SECURITY_ALERT',
    'ADMIN_LOGIN_FAIL',
    'ADMIN_OTP_FAIL',
    'LOGIN_FAIL',
    'PERMISSION_DENY',
  ]

  const [
    alertHistory,
    recentEvents,
    loginFails24h,
    loginFails1h,
    permDenials24h,
    jwtViolations24h,
    tenantViolations7d,
    topAttackingIps,
    adminLoginFails7d,
    securityAlerts7d,
  ] = await Promise.all([
    // Alert history az elmúlt 7 napra (timeline-hoz)
    prisma.auditLog.findMany({
      where: { action: 'SECURITY_ALERT', createdAt: { gte: w7d } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, details: true, createdAt: true, ip: true },
    }),

    // Legutóbbi 50 biztonsági esemény
    prisma.auditLog.findMany({
      where: { action: { in: SECURITY_ACTIONS }, createdAt: { gte: w24h } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        actorEmail: true,
        ip: true,
        details: true,
        createdAt: true,
        userId: true,
      },
    }),

    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: w1h } } }),
    prisma.auditLog.count({ where: { action: 'PERMISSION_DENY', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'JWT_VIOLATION', createdAt: { gte: w24h } } }),

    // Összes tenant isolation violation (all-time súlyos metrika)
    prisma.auditLog.count({ where: { action: 'TENANT_ISOLATION_VIOLATION', createdAt: { gte: w7d } } }),

    // Top 10 támadó IP az elmúlt 24h-ban
    prisma.auditLog.groupBy({
      by: ['ip'],
      where: {
        action: { in: ['LOGIN_FAIL', 'ADMIN_LOGIN_FAIL', 'RATE_LIMIT_BREACH', 'JWT_VIOLATION'] },
        createdAt: { gte: w24h },
        ip: { not: null },
      },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 10,
    }),

    prisma.auditLog.count({ where: { action: { in: ['ADMIN_LOGIN_FAIL', 'ADMIN_OTP_FAIL'] }, createdAt: { gte: w7d } } }),
    prisma.auditLog.count({ where: { action: 'SECURITY_ALERT', createdAt: { gte: w7d } } }),
  ])

  // Alert severity breakdown
  const alertsBySeverity = alertHistory.reduce<Record<string, number>>((acc, a) => {
    const sev = parseSeverity(a.details)
    acc[sev] = (acc[sev] ?? 0) + 1
    return acc
  }, {})

  return NextResponse.json({
    kpis: {
      securityAlerts7d,
      criticalAlerts7d: alertsBySeverity['CRITICAL'] ?? 0,
      highAlerts7d: alertsBySeverity['HIGH'] ?? 0,
      loginFails24h,
      loginFails1h,
      permDenials24h,
      jwtViolations24h,
      tenantViolations7d,
      adminLoginFails7d,
    },
    alertsBySeverity,
    recentEvents: recentEvents.map(e => ({
      id: e.id,
      action: e.action,
      actorEmail: e.actorEmail,
      ip: e.ip,
      userId: e.userId,
      details: e.details ? (() => { try { return JSON.parse(e.details!) } catch { return null } })() : null,
      createdAt: e.createdAt,
    })),
    topAttackingIps: topAttackingIps.map(r => ({ ip: r.ip, count: r._count.id })),
    alertHistory: alertHistory.slice(0, 50).map(a => ({
      id: a.id,
      severity: parseSeverity(a.details),
      ip: a.ip,
      createdAt: a.createdAt,
      details: a.details ? (() => { try { return JSON.parse(a.details!) } catch { return null } })() : null,
    })),
  })
}
