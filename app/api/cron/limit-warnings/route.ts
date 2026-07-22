import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/observability/logger'
import { sendGenericEmail } from '@/lib/email'
import { getWorkshopUsage } from '@/lib/usage'
import { getPlanLimits, type Plan } from '@/lib/pricing'
import { requireCronSecret } from '@/lib/cronAuth'
import {
  tryAcquireCronLock, releaseCronLock, recordCronResult,
  saveLimitGaugeSnapshot, type LimitGaugeCounts,
} from '@/lib/cronLock'

/**
 * Limit-figyelmeztető cron — naponta egyszer hívandó.
 *
 *   POST /api/cron/limit-warnings
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Aktív, nem-trial előfizetőknek küld emailt, ha bármely erőforrás-használatuk
 * (felhasználók / videók-hó / tárhely) eléri a limit 80%-át. Havi egyszer
 * (idempotens `Subscription.lastLimitWarningAt` flag), hogy ne legyen spam.
 * Korlátlan (null) limitnél nincs figyelmeztetés.
 */

const WARN_THRESHOLD = process.env.LIMIT_WARNING_THRESHOLD
  ? Math.min(1, Math.max(0, parseFloat(process.env.LIMIT_WARNING_THRESHOLD)))
  : 0.8

function sameMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()
}

export async function POST(req: NextRequest) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('limit-warnings')) return NextResponse.json({ skipped: true })

  const start = Date.now()
  let jobStatus: 'ok' | 'error' = 'ok'

  try {
  const now = new Date()
  const summary = { checked: 0, warned: 0, skipped: 0, errors: 0 }
  // 3C (ws2-coverage-audit.md): minden CHECKELT subscriptionre gyűjtjük (nem csak
  // amire email is megy) — a `workshops_near_plan_limit` gauge napi snapshotjához.
  const gaugeCounts: { warning: LimitGaugeCounts; critical: LimitGaugeCounts } = {
    warning: { users: 0, videos: 0, storage: 0 },
    critical: { users: 0, videos: 0, storage: 0 },
  }

  const subs = await prisma.subscription.findMany({
    where: { status: { in: ['ACTIVE', 'PAST_DUE'] }, plan: { not: 'TRIAL' } },
    include: { user: { select: { email: true, name: true } } },
  })

  const appBase = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')

  for (const sub of subs) {
    summary.checked++
    try {
      const limits = getPlanLimits(sub.plan as Plan)
      const usage = await getWorkshopUsage(sub.userId)

      const checks: Array<{ resource: keyof LimitGaugeCounts; label: string; used: number; limit: number | null; unit: string }> = [
        { resource: 'users', label: 'Felhasználók', used: usage.users, limit: limits.users, unit: '' },
        { resource: 'videos', label: 'Videók (e havi)', used: usage.videos, limit: limits.videosPerMonth, unit: '' },
        { resource: 'storage', label: 'Tárhely', used: usage.storageGB, limit: limits.storageGB, unit: ' GB' },
      ]

      for (const c of checks) {
        if (c.limit === null || c.limit <= 0) continue
        const ratio = c.used / c.limit
        if (ratio >= 1) gaugeCounts.critical[c.resource]++
        else if (ratio >= WARN_THRESHOLD) gaugeCounts.warning[c.resource]++
      }

      // Havi dedup: ebben a naptári hónapban már figyelmeztettünk → EMAIL-küldést kihagyjuk
      // (a gauge fentebb már frissült, azt a dedup nem érinti — napi friss állapotot tükröz).
      if (sub.lastLimitWarningAt && sameMonth(new Date(sub.lastLimitWarningAt), now)) {
        summary.skipped++
        continue
      }

      const warnings = checks
        .filter(c => c.limit !== null && c.limit > 0 && c.used / (c.limit as number) >= WARN_THRESHOLD)
        .map(c => ({ ...c, pct: Math.round((c.used / (c.limit as number)) * 100) }))

      if (warnings.length === 0) continue

      const rows = warnings.map(w => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${w.label}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:${w.pct >= 100 ? '#b91c1c' : '#b45309'};">
            ${w.used}${w.unit} / ${w.limit}${w.unit} (${w.pct}%)
          </td>
        </tr>`).join('')

      const html = `
        <h2 style="margin:0 0 8px;color:#1e293b;font-size:20px;">Közelíted a csomag limitjét</h2>
        <p style="margin:0 0 16px;color:#475569;font-size:14px;">Kedves ${sub.user.name || 'Felhasználó'}, az alábbi erőforrás(ok) elérték a határ 80%-át:</p>
        <table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:14px;">
          <tbody>${rows}</tbody>
        </table>
        <p style="margin:16px 0 0;color:#475569;font-size:14px;">Ha nem szeretnél fennakadást, érdemes magasabb csomagra váltani.</p>
        ${appBase ? `<div style="text-align:center;margin:24px 0 4px;">
          <a href="${appBase}/#pricing" style="display:inline-block;background:#ef8e4e;color:#fff;text-decoration:none;padding:12px 26px;border-radius:8px;font-weight:700;font-size:14px;">Csomagok megtekintése →</a>
        </div>` : ''}
      `

      // DB-t frissítjük ELŐBB — ha az email küldés sikertelen, nem küld dupla figyelmeztetőt.
      // Ha a DB-update dob, a catch blokk kezeli és email sem megy ki.
      await prisma.subscription.update({
        where: { userId: sub.userId },
        data: { lastLimitWarningAt: now },
      })

      await sendGenericEmail('limit_warning', sub.user.email, 'Figyelem: közelíted a csomag limitjét', html)
        .catch(err => { summary.errors++; logger.error('limit_warning.email_error', { error: String(err), userId: sub.userId }) })

      summary.warned++
    } catch (err) {
      summary.errors++
      logger.error('limit_warning.loop_error', { error: String(err), userId: sub.userId })
    }
  }

  await saveLimitGaugeSnapshot({ ...gaugeCounts, checkedAt: now.toISOString() })

  logger.info('cron.limit_warnings.done', summary)
  return NextResponse.json(summary)
  } catch (err) {
    jobStatus = 'error'
    throw err
  } finally {
    await recordCronResult('limit-warnings', jobStatus, Date.now() - start)
    await releaseCronLock('limit-warnings')
  }
}
