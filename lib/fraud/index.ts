import prisma from '../prisma'
import { logger } from '../observability/logger'
import { sendGenericEmail } from '../email'
import { escapeHtml as esc } from '../htmlEscape'
import {
  getOrCreateBaseline,
  updateBaselineOnPayment,
  incrementGraceAbuse,
  incrementPastDue,
} from './baseline'
import {
  detectAmountAnomaly,
  detectFrequencyAnomaly,
  detectGraceAbuse,
  detectReconciliationMismatch,
  detectDeferredAbuse,
} from './detectors'
import type { PaymentEvent, AlertSeverity, DetectorResult } from './types'

const ALERT_EMAIL = process.env.SECURITY_ALERT_EMAIL
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://szerviz-videocheck.fly.dev').replace(/\/$/, '')

// Pontszám → súlyossági szint
function scoreToSeverity(score: number): AlertSeverity {
  if (score >= 80) return 'CRITICAL'
  if (score >= 60) return 'HIGH'
  if (score >= 40) return 'MEDIUM'
  return 'LOW'
}

// Több detektor eredményéből egyetlen 0-100 pontszám.
// Stratégia: a legmagasabb score vezet (70%), a top-2 átlaga finomít (30%).
// Ez megakadályozza, hogy sok kis score egyenként mesterségesen feltolja a végeredményt.
function aggregateScores(results: DetectorResult[]): {
  score: number
  topDetectors: DetectorResult[]
} {
  const nonZero = results.filter(r => r.score > 0).sort((a, b) => b.score - a.score)
  if (nonZero.length === 0) return { score: 0, topDetectors: [] }

  const maxScore = nonZero[0].score
  const top2 = nonZero.slice(0, 2)
  const top2Avg = top2.reduce((s, r) => s + r.score, 0) / top2.length
  const aggregated = Math.min(Math.round(maxScore * 0.7 + top2Avg * 0.3), 100)

  return { score: aggregated, topDetectors: nonZero.slice(0, 3) }
}

// ── Fő belépési pont ─────────────────────────────────────────────────────────
// Minden fizetési eseménynél meghívható. Sosem dob kivételt — a fraud detektor
// nem akadályozhatja meg a fizetési folyamatot.
export async function analyzePaymentEvent(event: PaymentEvent): Promise<void> {
  try {
    const baseline = await getOrCreateBaseline(event.userId)
    const results: DetectorResult[] = []

    switch (event.eventType) {
      case 'payment_succeeded': {
        if (event.amount == null) break

        const recentTx = await prisma.simplePayOrder.count({
          where: {
            userId: event.userId,
            status: 'SUCCESS',
            createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
          },
        })

        results.push(detectAmountAnomaly(event.amount, baseline))
        results.push(detectFrequencyAnomaly(recentTx, baseline))
        results.push(detectGraceAbuse(baseline))
        results.push(detectDeferredAbuse(baseline))

        // Baseline frissítése UTÁNA — ne torzítsa önmagát
        await updateBaselineOnPayment(event.userId, event.amount, new Date())
        break
      }

      case 'payment_failed': {
        await incrementPastDue(event.userId)
        // Frissített számlálóval futtatjuk a detektort
        results.push(detectDeferredAbuse({ ...baseline, pastDueEpisodes: baseline.pastDueEpisodes + 1 }))
        results.push(detectGraceAbuse(baseline))
        break
      }

      case 'grace_period_started': {
        await incrementGraceAbuse(event.userId)
        results.push(detectGraceAbuse({ ...baseline, gracePeriodAbuses: baseline.gracePeriodAbuses + 1 }))
        break
      }

      case 'bank_transfer_received': {
        const meta = event.metadata ?? {}
        const received = Number(meta.receivedAmount ?? 0)
        const expected = Number(meta.expectedAmount ?? 0)
        const hasRef = Boolean(meta.hasValidReference)
        results.push(detectReconciliationMismatch(received, expected, hasRef))
        break
      }
    }

    const { score, topDetectors } = aggregateScores(results)
    if (score < 25 || topDetectors.length === 0) return

    const severity = scoreToSeverity(score)
    const top = topDetectors[0]

    const alert = await prisma.fraudAlert.create({
      data: {
        userId: event.userId,
        alertType: top.type,
        severity,
        riskScore: score,
        entityType: event.entityType,
        entityId: event.entityId,
        title: top.title,
        details: {
          detectors: topDetectors,
          allScores: results.map(r => ({ type: r.type, score: r.score })),
          event: { eventType: event.eventType, amount: event.amount ?? null },
          baseline: {
            sampleCount: baseline.sampleCount,
            avgAmount: Math.round(baseline.avgAmount),
            monthlyTxAvg: +baseline.monthlyTxAvg.toFixed(2),
          },
        },
      },
    })

    logger.warn('fraud.alert_created', {
      alertId: alert.id,
      userId: event.userId,
      severity,
      riskScore: score,
      alertType: top.type,
    })

    if ((severity === 'CRITICAL' || severity === 'HIGH') && ALERT_EMAIL) {
      await sendFraudAlertEmail(alert.id, event.userId, severity, score, top)
    }
  } catch (err) {
    // Sosem dobjuk tovább — a fraud detektálás nem állíthatja meg a fizetési folyamatot
    logger.error('fraud.analyze_error', { error: String(err), userId: event.userId })
  }
}

async function sendFraudAlertEmail(
  alertId: string,
  userId: string,
  severity: AlertSeverity,
  riskScore: number,
  topDetector: DetectorResult,
): Promise<void> {
  if (!ALERT_EMAIL) return

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, company: true },
  })

  const sevColor: Record<AlertSeverity, string> = {
    CRITICAL: '#dc2626', HIGH: '#d97706', MEDIUM: '#2563eb', LOW: '#16a34a',
  }
  const sevLabel: Record<AlertSeverity, string> = {
    CRITICAL: 'KRITIKUS', HIGH: 'MAGAS', MEDIUM: 'KÖZEPES', LOW: 'ALACSONY',
  }

  const html = `<!DOCTYPE html><html lang="hu">
<head><meta charset="UTF-8"><style>
  body{margin:0;padding:20px;background:#f8fafc;font-family:Arial,sans-serif;}
</style></head>
<body>
<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.1);">
  <div style="background:#1e293b;padding:24px 32px;">
    <p style="margin:0 0 4px;font-size:22px;color:#fff;font-weight:700;">🔍 Fizetési anomália detektálva</p>
    <p style="margin:0;color:#94a3b8;font-size:13px;">
      Kockázati pontszám: <strong style="color:#fff;">${riskScore}/100</strong> &bull;
      Súlyosság: <span style="color:${sevColor[severity]};font-weight:700;">${sevLabel[severity]}</span>
    </p>
  </div>
  <div style="padding:24px 32px;">
    <div style="background:#f8fafc;border-left:4px solid ${sevColor[severity]};padding:16px 20px;border-radius:4px;margin-bottom:24px;">
      <p style="margin:0 0 4px;font-weight:700;color:#1e293b;">${esc(topDetector.title)}</p>
      <p style="margin:0;color:#64748b;font-size:13px;">Típus: ${esc(topDetector.type)}</p>
    </div>
    <table style="width:100%;font-size:14px;border-collapse:collapse;margin-bottom:24px;">
      <tr><td style="color:#64748b;padding:4px 0;width:140px;">Felhasználó:</td>
          <td style="color:#1e293b;font-weight:600;">${esc(user?.email ?? userId)}</td></tr>
      ${user?.company ? `<tr><td style="color:#64748b;padding:4px 0;">Szerviz:</td><td style="color:#1e293b;">${esc(user.company)}</td></tr>` : ''}
      <tr><td style="color:#64748b;padding:4px 0;">Riasztás ID:</td>
          <td style="color:#94a3b8;font-family:monospace;font-size:12px;">${alertId}</td></tr>
    </table>
    <div style="text-align:center;">
      <a href="${APP_URL}/admin/fraud"
        style="display:inline-block;background:#1e293b;color:#fff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:700;font-size:14px;">
        Riasztás átvizsgálása →
      </a>
    </div>
  </div>
  <div style="padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;text-align:center;">
    Szerviz VideoCheck — Fizetési anomália monitor
  </div>
</div>
</body></html>`

  try {
    await sendGenericEmail(
      'fraud_alert',
      ALERT_EMAIL,
      `[${sevLabel[severity]}] Fizetési anomália – ${user?.email ?? userId}`,
      html,
    )
  } catch (err) {
    logger.error('fraud.alert_email_failed', { error: String(err) })
  }
}
