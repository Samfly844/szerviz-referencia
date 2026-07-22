import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { sendGenericEmail } from '@/lib/email'
import { BASE_MONTHLY_PRICE } from '@/lib/pricing'
import { requireCronSecret } from '@/lib/cronAuth'
import { tryAcquireCronLock, releaseCronLock, recordCronResult } from '@/lib/cronLock'

export const dynamic = 'force-dynamic'

const ADDON_PRICES: Record<string, number> = {
  sms: 9900, storage_100: 4900, ai_pro: 29900, white_label: 49900,
  users_5: 14900, videos_500: 9900, location_1: 19900, priority_support: 24900,
}

export async function GET(req: Request) {
  const denied = requireCronSecret(req)
  if (denied) return denied
  if (!await tryAcquireCronLock('kpi-report')) return NextResponse.json({ skipped: true })

  const start = Date.now()
  let jobStatus: 'ok' | 'error' = 'ok'

  try {
  const now = new Date()
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)

  const [planBreakdown, newUsers7d, newUsers30d, conversions30d, churn30d, addonsAgg, topActive] = await Promise.all([
    prisma.subscription.groupBy({ by: ['plan', 'status'], _count: { id: true } }),
    prisma.user.count({ where: { role: 'OWNER', createdAt: { gte: sevenDaysAgo } } }),
    prisma.user.count({ where: { role: 'OWNER', createdAt: { gte: thirtyDaysAgo } } }),
    prisma.subscription.count({ where: { status: 'ACTIVE', stripeSubscriptionId: { not: null }, updatedAt: { gte: thirtyDaysAgo } } }),
    prisma.subscription.count({ where: { status: { in: ['EXPIRED', 'CANCELED'] }, updatedAt: { gte: thirtyDaysAgo } } }),
    prisma.subscription.findMany({ where: { status: 'ACTIVE' }, select: { addons: true } }),
    prisma.subscription.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      select: { plan: true, billingInterval: true, updatedAt: true },
    }),
  ])

  const planMrr: Record<string, number> = {}
  const planCount: Record<string, number> = {}
  const statusCount: Record<string, number> = {}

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

  let addonMrr = 0
  for (const sub of addonsAgg) {
    if (!Array.isArray(sub.addons)) continue
    for (const addon of sub.addons as Array<{ type: string; canceledAt: string | null }>) {
      if (!addon.canceledAt && addon.type in ADDON_PRICES) addonMrr += ADDON_PRICES[addon.type]!
    }
  }

  const totalMrr = Object.values(planMrr).reduce((s, v) => s + v, 0) + addonMrr
  const totalActive = statusCount.ACTIVE ?? 0
  const totalTrial = planCount.TRIAL ?? 0
  const convRate = newUsers30d > 0 ? Math.round((conversions30d / newUsers30d) * 100) : 0

  const fmtHuf = (n: number) => `${Math.round(n / 100).toLocaleString('hu-HU')} Ft`
  const planLabel: Record<string, string> = {
    VIDEOCHECK: 'Starter', PROFESSIONAL: 'Pro', PREMIUM: 'Enterprise', TRIAL: 'Trial',
  }

  const planRows = Object.entries(planMrr)
    .map(([p, mrr]) => `<tr><td>${planLabel[p] ?? p}</td><td>${planCount[p] ?? 0} aktív</td><td>${fmtHuf(mrr)}</td></tr>`)
    .join('')

  const html = `
<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{font-family:Arial,sans-serif;background:#f8fafc;color:#1e293b;margin:0;padding:0}
.wrap{max-width:600px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)}
.header{background:linear-gradient(135deg,#0f172a,#1e3a5f);padding:28px 32px;color:#fff}
.header h1{margin:0;font-size:1.25rem;font-weight:700}
.header p{margin:6px 0 0;opacity:.7;font-size:.875rem}
.body{padding:28px 32px}
.kpi-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0}
.kpi{background:#f1f5f9;border-radius:10px;padding:16px}
.kpi-value{font-size:1.75rem;font-weight:800;color:#0f172a;margin:4px 0}
.kpi-label{font-size:.8125rem;color:#64748b;font-weight:600}
.kpi-mrr{background:linear-gradient(135deg,#eff6ff,#dbeafe)}
.section{margin-top:24px}
.section h3{font-size:.9375rem;font-weight:700;color:#0f172a;margin:0 0 12px}
table{width:100%;border-collapse:collapse;font-size:.875rem}
th{text-align:left;padding:8px 10px;background:#f8fafc;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0}
td{padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#334155}
.tag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:.75rem;font-weight:600}
.tag-up{background:#d1fae5;color:#065f46}
.tag-down{background:#fee2e2;color:#991b1b}
.footer{padding:16px 32px;background:#f8fafc;font-size:.8125rem;color:#94a3b8;border-top:1px solid #e2e8f0}
</style></head><body><div class="wrap">
<div class="header">
  <h1>📊 Heti KPI riport</h1>
  <p>${now.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</p>
</div>
<div class="body">
  <div class="kpi-grid">
    <div class="kpi kpi-mrr">
      <div class="kpi-label">Havi bevétel (MRR)</div>
      <div class="kpi-value">${fmtHuf(totalMrr)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Aktív előfizetők</div>
      <div class="kpi-value">${totalActive}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Trial felhasználók</div>
      <div class="kpi-value">${totalTrial}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Konverziós arány (30 nap)</div>
      <div class="kpi-value">${convRate}%</div>
    </div>
  </div>

  <div class="section">
    <h3>Elmúlt 7 nap</h3>
    <table>
      <tr><th>Metrika</th><th>Érték</th><th></th></tr>
      <tr><td>Új regisztrációk</td><td>${newUsers7d}</td><td><span class="tag ${newUsers7d > 0 ? 'tag-up' : ''}">${newUsers7d > 0 ? '↑' : '–'}</span></td></tr>
    </table>
  </div>

  <div class="section">
    <h3>Elmúlt 30 nap</h3>
    <table>
      <tr><th>Metrika</th><th>Érték</th></tr>
      <tr><td>Új regisztrációk</td><td>${newUsers30d}</td></tr>
      <tr><td>Trial → Aktív konverziók</td><td>${conversions30d}</td></tr>
      <tr><td>Lemondások (churn)</td><td>${churn30d} <span class="tag ${churn30d > 0 ? 'tag-down' : ''}">${churn30d > 0 ? '!' : '✓'}</span></td></tr>
    </table>
  </div>

  <div class="section">
    <h3>MRR csomagonként</h3>
    <table>
      <tr><th>Csomag</th><th>Előfizetők</th><th>MRR</th></tr>
      ${planRows}
      <tr><td><strong>Add-onok</strong></td><td>–</td><td>${fmtHuf(addonMrr)}</td></tr>
      <tr><td><strong>Összesen</strong></td><td><strong>${totalActive}</strong></td><td><strong>${fmtHuf(totalMrr)}</strong></td></tr>
    </table>
  </div>

  <div class="section">
    <h3>Legutóbb aktivált előfizetések</h3>
    <table>
      <tr><th>Csomag</th><th>Ciklus</th><th>Aktiválva</th></tr>
      ${topActive.map(s => `<tr><td>${planLabel[s.plan] ?? s.plan}</td><td>${s.billingInterval ?? 'monthly'}</td><td>${new Date(s.updatedAt).toLocaleDateString('hu-HU')}</td></tr>`).join('')}
    </table>
  </div>
</div>
<div class="footer">Szerviz VideoCheck · Automatikus heti KPI riport · <a href="${process.env.NEXT_PUBLIC_APP_URL}/admin">Admin panel</a></div>
</div></body></html>`

  const adminEmail = process.env.ADMIN_EMAIL || process.env.RESEND_FROM_EMAIL || 'admin@szerviz-videocheck.fly.dev'
  await sendGenericEmail(
    'kpi_report',
    adminEmail,
    `📊 Heti KPI riport — MRR: ${fmtHuf(totalMrr)} | Aktív: ${totalActive} | Konverzió: ${convRate}%`,
    html,
  )

  return NextResponse.json({
    sent: true,
    mrr: totalMrr,
    active: totalActive,
    trial: totalTrial,
    conversionRate: convRate,
  })
  } catch (err) {
    jobStatus = 'error'
    throw err
  } finally {
    await recordCronResult('kpi-report', jobStatus, Date.now() - start)
    await releaseCronLock('kpi-report')
  }
}
