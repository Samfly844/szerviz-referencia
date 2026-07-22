import prisma from './prisma'
import { randomUUID } from 'crypto'

export type AlertSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'

export interface SecurityAlert {
  id: string
  severity: AlertSeverity
  type: string
  title: string
  description: string
  ip?: string | null
  userId?: string | null
  email?: string | null
  count: number
  windowMinutes: number
  detectedAt: Date
  details: Record<string, unknown>
}

// Küszöbértékek: ezek felett tüzel a riasztás
const T = {
  ADMIN_LOGIN_FAIL_5M: 3,
  LOGIN_FAIL_IP_15M: 10,
  LOGIN_FAIL_USER_15M: 5,
  RATE_LIMIT_BREACH_15M: 50,
  PERMISSION_DENY_USER_15M: 10,
  MASS_DELETE_1H: 20,
  MASS_EXPORT_1H: 5,
} as const

function since(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000)
}

export async function detectAnomalies(): Promise<SecurityAlert[]> {
  const alerts: SecurityAlert[] = []
  const now = new Date()

  // ── CRITICAL: JWT algorithm manipulation ────────────────────────────────────
  const jwtTamperRows = await prisma.auditLog.groupBy({
    by: ['ip'],
    where: { action: 'JWT_VIOLATION', createdAt: { gte: since(15) } },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of jwtTamperRows) {
    // Ha részletek tartalmazzák az "algorithm" szót, algorithm-tampering
    const samples = await prisma.auditLog.findFirst({
      where: {
        action: 'JWT_VIOLATION',
        ip: row.ip,
        createdAt: { gte: since(15) },
        details: { contains: 'algorithm' },
      },
      select: { id: true },
    })
    if (samples) {
      alerts.push({
        id: randomUUID(),
        severity: 'CRITICAL',
        type: 'JWT_ALGORITHM_TAMPERING',
        title: 'JWT Algorithm Manipulation',
        description: `${row._count.id} JWT algorithm tampering kísérlet IP-ről: ${row.ip}`,
        ip: row.ip,
        count: row._count.id,
        windowMinutes: 15,
        detectedAt: now,
        details: { ip: row.ip, count: row._count.id },
      })
    }
  }

  // ── CRITICAL: Tenant isolation violations ───────────────────────────────────
  const tenantRows = await prisma.auditLog.groupBy({
    by: ['userId', 'ip'],
    where: { action: 'TENANT_ISOLATION_VIOLATION', createdAt: { gte: since(60) } },
    _count: { id: true },
  })
  for (const row of tenantRows) {
    alerts.push({
      id: randomUUID(),
      severity: 'CRITICAL',
      type: 'TENANT_ISOLATION_VIOLATION',
      title: 'Tenant Isolation Violation',
      description: `Cross-tenant hozzáférési kísérlet: user=${row.userId} IP=${row.ip}`,
      ip: row.ip,
      userId: row.userId,
      count: row._count.id,
      windowMinutes: 60,
      detectedAt: now,
      details: { userId: row.userId, ip: row.ip, count: row._count.id },
    })
  }

  // ── CRITICAL: Admin panel brute force (3+ in 5 min) ─────────────────────────
  const adminFailRows = await prisma.auditLog.groupBy({
    by: ['ip'],
    where: { action: 'ADMIN_LOGIN_FAIL', createdAt: { gte: since(5) } },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of adminFailRows.filter(r => r._count.id >= T.ADMIN_LOGIN_FAIL_5M)) {
    alerts.push({
      id: randomUUID(),
      severity: 'CRITICAL',
      type: 'ADMIN_BRUTE_FORCE',
      title: 'Admin Panel Brute Force',
      description: `${row._count.id} sikertelen admin bejelentkezés IP-ről ${row.ip} (5 perc)`,
      ip: row.ip,
      count: row._count.id,
      windowMinutes: 5,
      detectedAt: now,
      details: { ip: row.ip, count: row._count.id },
    })
  }

  // ── HIGH: Login fail burst per IP (10+ in 15 min) ───────────────────────────
  const loginFailIpRows = await prisma.auditLog.groupBy({
    by: ['ip'],
    where: { action: 'LOGIN_FAIL', createdAt: { gte: since(15) } },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of loginFailIpRows.filter(r => r._count.id >= T.LOGIN_FAIL_IP_15M)) {
    alerts.push({
      id: randomUUID(),
      severity: 'HIGH',
      type: 'BRUTE_FORCE_IP',
      title: 'Brute Force (IP)',
      description: `${row._count.id} sikertelen bejelentkezés IP-ről ${row.ip} (15 perc)`,
      ip: row.ip,
      count: row._count.id,
      windowMinutes: 15,
      detectedAt: now,
      details: { ip: row.ip, count: row._count.id },
    })
  }

  // ── HIGH: Login fail burst per user/email (5+ in 15 min) ────────────────────
  const loginFailUserRows = await prisma.auditLog.groupBy({
    by: ['actorEmail'],
    where: {
      action: 'LOGIN_FAIL',
      createdAt: { gte: since(15) },
      actorEmail: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of loginFailUserRows.filter(r => r._count.id >= T.LOGIN_FAIL_USER_15M)) {
    alerts.push({
      id: randomUUID(),
      severity: 'HIGH',
      type: 'ACCOUNT_TARGETED_ATTACK',
      title: 'Fiók-célzott Támadás',
      description: `${row._count.id} sikertelen bejelentkezés: ${row.actorEmail} (15 perc)`,
      email: row.actorEmail,
      count: row._count.id,
      windowMinutes: 15,
      detectedAt: now,
      details: { email: row.actorEmail, count: row._count.id },
    })
  }

  // ── HIGH: DDoS/scraping pattern from rate limit breaches ────────────────────
  const rlRows = await prisma.auditLog.groupBy({
    by: ['ip'],
    where: { action: 'RATE_LIMIT_BREACH', createdAt: { gte: since(15) } },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of rlRows.filter(r => r._count.id >= T.RATE_LIMIT_BREACH_15M)) {
    alerts.push({
      id: randomUUID(),
      severity: 'HIGH',
      type: 'DDOS_PATTERN',
      title: 'DDoS / Scraping Minta',
      description: `${row._count.id} rate limit breach IP-ről ${row.ip} (15 perc)`,
      ip: row.ip,
      count: row._count.id,
      windowMinutes: 15,
      detectedAt: now,
      details: { ip: row.ip, count: row._count.id },
    })
  }

  // ── MEDIUM: Privilege escalation (10+ PERMISSION_DENY in 15 min) ─────────────
  const permDenyRows = await prisma.auditLog.groupBy({
    by: ['userId'],
    where: {
      action: 'PERMISSION_DENY',
      createdAt: { gte: since(15) },
      userId: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of permDenyRows.filter(r => r._count.id >= T.PERMISSION_DENY_USER_15M)) {
    alerts.push({
      id: randomUUID(),
      severity: 'MEDIUM',
      type: 'PRIVILEGE_ESCALATION_ATTEMPT',
      title: 'Jogosultság-eszkaláció Kísérlet',
      description: `${row._count.id} megtagadott hozzáférés: userId=${row.userId} (15 perc)`,
      userId: row.userId,
      count: row._count.id,
      windowMinutes: 15,
      detectedAt: now,
      details: { userId: row.userId, count: row._count.id },
    })
  }

  // ── MEDIUM: Mass deletion (20+ in 1 hour) ───────────────────────────────────
  const massDelRows = await prisma.auditLog.groupBy({
    by: ['userId'],
    where: {
      action: 'DELETE',
      createdAt: { gte: since(60) },
      userId: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of massDelRows.filter(r => r._count.id >= T.MASS_DELETE_1H)) {
    alerts.push({
      id: randomUUID(),
      severity: 'MEDIUM',
      type: 'MASS_DATA_DELETION',
      title: 'Tömeges Adattörlés',
      description: `userId=${row.userId} törölte: ${row._count.id} rekord (1 óra)`,
      userId: row.userId,
      count: row._count.id,
      windowMinutes: 60,
      detectedAt: now,
      details: { userId: row.userId, count: row._count.id },
    })
  }

  // ── LOW: Mass export (5+ in 1 hour) ─────────────────────────────────────────
  const massExpRows = await prisma.auditLog.groupBy({
    by: ['userId'],
    where: {
      action: 'EXPORT',
      createdAt: { gte: since(60) },
      userId: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })
  for (const row of massExpRows.filter(r => r._count.id >= T.MASS_EXPORT_1H)) {
    alerts.push({
      id: randomUUID(),
      severity: 'LOW',
      type: 'MASS_DATA_EXPORT',
      title: 'Tömeges Adatexport',
      description: `userId=${row.userId} exportált: ${row._count.id} alkalom (1 óra)`,
      userId: row.userId,
      count: row._count.id,
      windowMinutes: 60,
      detectedAt: now,
      details: { userId: row.userId, count: row._count.id },
    })
  }

  return alerts
}

// Elastic Common Schema (ECS) kompatibilis SIEM event formátum
export function toSiemEvent(alert: SecurityAlert, serviceName: string): Record<string, unknown> {
  return {
    '@timestamp': alert.detectedAt.toISOString(),
    'event.kind': 'alert',
    'event.category': ['authentication', 'intrusion_detection'],
    'event.type': ['indicator'],
    'event.severity': severityToInt(alert.severity),
    'event.id': alert.id,
    'event.reason': alert.description,
    'rule.name': alert.type,
    'rule.description': alert.title,
    'service.name': serviceName,
    'source.ip': alert.ip ?? undefined,
    'user.id': alert.userId ?? undefined,
    'user.email': alert.email ?? undefined,
    'threat.indicator.count': alert.count,
    labels: {
      severity: alert.severity,
      window_minutes: alert.windowMinutes,
      alert_type: alert.type,
    },
  }
}

function severityToInt(s: AlertSeverity): number {
  return { CRITICAL: 90, HIGH: 70, MEDIUM: 50, LOW: 25 }[s]
}
