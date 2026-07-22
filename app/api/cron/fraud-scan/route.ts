// POST /api/cron/fraud-scan  Authorization: Bearer <CRON_SECRET>
// Javasolt futási frekvencia: naponta egyszer (Fly.io scheduled machine).
// Átvizsgálja az összes PAST_DUE előfizetést és felhalmozódó grace period visszaéléseket.
//
// Fly.io config példa (fly.toml):
//   [processes]
//   fraud_scan = "node -e \"fetch('http://localhost:8080/api/cron/fraud-scan', {method:'POST', headers:{Authorization:'Bearer '+process.env.CRON_SECRET}})\""
//   [services.concurrency]
//   cron_schedule = "0 6 * * *"

import { NextRequest, NextResponse } from 'next/server'
import { requireCronSecret } from '@/lib/cronAuth'
import { tryAcquireCronLock, releaseCronLock, recordCronResult } from '@/lib/cronLock'
import { logger } from '@/lib/observability/logger'
import prisma from '@/lib/prisma'
import { analyzePaymentEvent } from '@/lib/fraud'
import { incrementGraceAbuse } from '@/lib/fraud/baseline'

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('fraud-scan')) return NextResponse.json({ skipped: true })

  const start = Date.now()
  let newAlerts = 0
  let scanned = 0
  let jobStatus: 'ok' | 'error' = 'ok'

  try {
    // ── 1. PAST_DUE előfizetések ismétlődő elmaradás-vizsgálata ──────────────
    const pastDueSubs = await prisma.subscription.findMany({
      where: { status: 'PAST_DUE' },
      select: { userId: true, id: true },
    })

    for (const sub of pastDueSubs) {
      await analyzePaymentEvent({
        userId: sub.userId,
        eventType: 'payment_failed',
        entityType: 'subscription',
        entityId: sub.id,
      })
      scanned++
    }

    // ── 2. Régóta PAST_DUE (>30 nap) → valószínű türelmi idő visszaélés ─────
    const since30 = new Date(Date.now() - 30 * 86_400_000)
    const longOverdue = await prisma.subscription.findMany({
      where: {
        status: 'PAST_DUE',
        updatedAt: { lt: since30 },
      },
      select: { userId: true, id: true },
    })

    for (const sub of longOverdue) {
      await incrementGraceAbuse(sub.userId)
      await analyzePaymentEvent({
        userId: sub.userId,
        eventType: 'grace_period_started',
        entityType: 'subscription',
        entityId: sub.id,
      })
    }

    // ── 3. Friss riasztások számlálása ─────────────────────────────────────
    const freshAlerts = await prisma.fraudAlert.count({
      where: { createdAt: { gte: new Date(start) } },
    })
    newAlerts = freshAlerts

    logger.info('cron.fraud_scan.done', {
      durationMs: Date.now() - start,
      scanned,
      newAlerts,
      longOverdueCount: longOverdue.length,
    })

    return NextResponse.json({
      ok: true,
      scanned,
      newAlerts,
      durationMs: Date.now() - start,
    })
  } catch (err) {
    jobStatus = 'error'
    logger.error('cron.fraud_scan.error', { error: String(err), durationMs: Date.now() - start })
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 })
  } finally {
    await recordCronResult('fraud-scan', jobStatus, Date.now() - start)
    await releaseCronLock('fraud-scan')
  }
}
