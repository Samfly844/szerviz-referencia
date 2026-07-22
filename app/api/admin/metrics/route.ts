import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'
import { BASE_MONTHLY_PRICE } from '@/lib/pricing'

export const dynamic = 'force-dynamic'

/**
 * T4.4.3 — KPI dashboard endpoint (admin only)
 *
 * Visszaadja:
 *  - Plan breakdown (count per plan/status)
 *  - MRR (Monthly Recurring Revenue) csomagok alapján
 *  - Trial → ACTIVE conversion (utolsó 30 nap)
 *  - Churn (utolsó 30 nap: ACTIVE → EXPIRED/CANCELED)
 *  - Új regisztrációk (utolsó 30 nap)
 */
export async function GET() {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const now = new Date()
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  const [
    planBreakdown,
    newUsersLast30d,
    trialToActiveLast30d,
    churnLast30d,
    addonsAgg,
  ] = await Promise.all([
    // Plan × Status breakdown
    prisma.subscription.groupBy({
      by: ['plan', 'status'],
      _count: { id: true },
    }),

    // Új regisztrációk (utolsó 30 nap)
    prisma.user.count({
      where: {
        role: 'OWNER',
        createdAt: { gte: thirtyDaysAgo },
      },
    }),

    // ACTIVE subscription-ök ahol a subscription az utolsó 30 napban lett ACTIVE
    // (proxy: status=ACTIVE + stripeSubscriptionId megvan + updatedAt > 30 nap)
    prisma.subscription.count({
      where: {
        status: 'ACTIVE',
        stripeSubscriptionId: { not: null },
        updatedAt: { gte: thirtyDaysAgo },
      },
    }),

    // Churn: EXPIRED vagy CANCELED az utolsó 30 napban
    prisma.subscription.count({
      where: {
        status: { in: ['EXPIRED', 'CANCELED'] },
        updatedAt: { gte: thirtyDaysAgo },
      },
    }),

    // Add-on bevétel: aktív subscription-ök addons mezőjéből
    prisma.subscription.findMany({
      where: { status: 'ACTIVE' },
      select: { addons: true },
    }),
  ])

  // ── MRR számítás ─────────────────────────────────────────────────────────
  const planMrr: Record<string, number> = {
    VIDEOCHECK: 0,
    PROFESSIONAL: 0,
    PREMIUM: 0,
  }
  const planCount: Record<string, number> = { TRIAL: 0, VIDEOCHECK: 0, PROFESSIONAL: 0, PREMIUM: 0 }
  const statusCount: Record<string, number> = { TRIAL: 0, ACTIVE: 0, PAST_DUE: 0, EXPIRED: 0, CANCELED: 0 }

  for (const row of planBreakdown) {
    const plan = row.plan as string
    const status = row.status as string
    const count = row._count.id

    planCount[plan] = (planCount[plan] ?? 0) + count
    statusCount[status] = (statusCount[status] ?? 0) + count

    if (status === 'ACTIVE' && plan in BASE_MONTHLY_PRICE) {
      planMrr[plan] = (planMrr[plan] ?? 0) + count * BASE_MONTHLY_PRICE[plan as keyof typeof BASE_MONTHLY_PRICE]
    }
  }

  // Add-on MRR (JSON-ból aggregálva)
  const ADDON_PRICES: Record<string, number> = {
    sms: 9900,
    storage_100: 4900,
    ai_pro: 29900,
    white_label: 49900,
    users_5: 14900,
    videos_500: 9900,
    location_1: 19900,
    priority_support: 24900,
  }

  let addonMrr = 0
  for (const sub of addonsAgg) {
    if (!Array.isArray(sub.addons)) continue
    for (const addon of sub.addons as Array<{ type: string; canceledAt: string | null }>) {
      if (!addon.canceledAt && addon.type in ADDON_PRICES) {
        addonMrr += ADDON_PRICES[addon.type]!
      }
    }
  }

  const totalMrr = Object.values(planMrr).reduce((s, v) => s + v, 0) + addonMrr

  // ── Conversion rate ───────────────────────────────────────────────────────
  const trialCount = planCount.TRIAL ?? 0
  const conversionRate = newUsersLast30d > 0
    ? Math.round((trialToActiveLast30d / newUsersLast30d) * 100)
    : 0

  return NextResponse.json({
    generatedAt: now.toISOString(),
    mrr: {
      total: totalMrr,
      byPlan: planMrr,
      addons: addonMrr,
    },
    plans: {
      counts: planCount,
      active: statusCount.ACTIVE ?? 0,
      trial: trialCount,
      pastDue: statusCount.PAST_DUE ?? 0,
      expired: statusCount.EXPIRED ?? 0,
    },
    last30d: {
      newRegistrations: newUsersLast30d,
      conversions: trialToActiveLast30d,
      churn: churnLast30d,
      conversionRatePct: conversionRate,
    },
  })
}
