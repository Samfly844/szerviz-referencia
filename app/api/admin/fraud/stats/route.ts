import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'

export const dynamic = 'force-dynamic'

export async function GET() {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const since30 = new Date(Date.now() - 30 * 86_400_000)

  const [statusBreakdown, severityBreakdown, last30, typeBreakdown] = await Promise.all([
    prisma.fraudAlert.groupBy({
      by: ['status'],
      _count: { id: true },
    }),
    prisma.fraudAlert.groupBy({
      by: ['severity'],
      where: { status: 'open' },
      _count: { id: true },
    }),
    prisma.fraudAlert.count({ where: { createdAt: { gte: since30 } } }),
    prisma.fraudAlert.groupBy({
      by: ['alertType'],
      where: { status: { not: 'false_positive' } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
    }),
  ])

  const total = statusBreakdown.reduce((s, r) => s + r._count.id, 0)
  const falsePositive = statusBreakdown.find(r => r.status === 'false_positive')?._count.id ?? 0
  const reviewed = statusBreakdown.find(r => r.status === 'reviewed')?._count.id ?? 0
  const falsePositiveRate =
    reviewed + falsePositive > 0
      ? Math.round((falsePositive / (reviewed + falsePositive)) * 100)
      : null

  return NextResponse.json({
    totalAlerts: total,
    openAlerts: statusBreakdown.find(r => r.status === 'open')?._count.id ?? 0,
    last30Days: last30,
    falsePositiveRate,
    statusBreakdown: Object.fromEntries(statusBreakdown.map(r => [r.status, r._count.id])),
    severityBreakdown: Object.fromEntries(severityBreakdown.map(r => [r.severity, r._count.id])),
    typeBreakdown: typeBreakdown.map(r => ({ type: r.alertType, count: r._count.id })),
  })
}
