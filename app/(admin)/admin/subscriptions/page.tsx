import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<{ q?: string; plan?: string; status?: string; page?: string }>
}

const PAGE_SIZE = 50

const PLANS = ['TRIAL', 'VIDEOCHECK', 'PROFESSIONAL', 'PREMIUM']
const STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED']

export default async function AdminSubscriptionsPage({ searchParams }: Props) {
  await requireAdminPage()
  const params = await searchParams
  const q = (params.q || '').slice(0, 200).trim()
  const planFilter = (params.plan || '').toUpperCase()
  const statusFilter = (params.status || '').toUpperCase()
  const page = Math.max(1, Math.min(10000, parseInt(params.page || '1', 10) || 1))

  const where: Record<string, unknown> = {}
  if (PLANS.includes(planFilter)) where.plan = planFilter
  if (STATUSES.includes(statusFilter)) where.status = statusFilter
  if (q) {
    where.user = {
      OR: [
        { email: { startsWith: q.toLowerCase(), mode: 'insensitive' } },
        { company: { startsWith: q, mode: 'insensitive' } },
      ],
    }
  }

  const [subs, total, planStats] = await Promise.all([
    prisma.subscription.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      include: {
        user: {
          select: { id: true, email: true, name: true, company: true },
        },
      },
    }),
    prisma.subscription.count({ where }),
    prisma.subscription.groupBy({
      by: ['plan', 'status'],
      _count: { _all: true },
    }),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const merged = { q, plan: planFilter, status: statusFilter, page, ...overrides }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== 0) qs.set(k, String(v))
    }
    return `/admin/subscriptions?${qs.toString()}`
  }

  // Plan-level stats összesítés (összes status együtt)
  const planTotals = new Map<string, number>()
  for (const s of planStats) {
    planTotals.set(s.plan, (planTotals.get(s.plan) ?? 0) + s._count._all)
  }
  const activeByPlan = new Map<string, number>()
  for (const s of planStats) {
    if (s.status === 'ACTIVE') {
      activeByPlan.set(s.plan, (activeByPlan.get(s.plan) ?? 0) + s._count._all)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: 0 }}>
          <Icon name="card" size={20} /> Előfizetések
        </h1>
        <div style={{ color: 'var(--text2)', fontSize: '0.85rem' }}>
          Találat: <strong>{total.toLocaleString('hu-HU')}</strong>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
        {PLANS.map(p => {
          const active = activeByPlan.get(p) ?? 0
          const tot = planTotals.get(p) ?? 0
          return (
            <div key={p} className="card" style={{ padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {p}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 700 }}>
                {active.toLocaleString('hu-HU')}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>
                aktív / {tot.toLocaleString('hu-HU')} összesen
              </div>
            </div>
          )
        })}
      </div>

      <form method="GET" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Email / cég"
          className="input"
          style={{ minWidth: 220 }}
          maxLength={200}
        />
        <select name="plan" defaultValue={planFilter} className="input" style={{ minWidth: 140 }}>
          <option value="">Összes csomag</option>
          {PLANS.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select name="status" defaultValue={statusFilter} className="input" style={{ minWidth: 140 }}>
          <option value="">Összes státusz</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="submit" className="btn btn-primary btn-sm">Keresés</button>
        {(q || planFilter || statusFilter) && (
          <Link href="/admin/subscriptions" className="btn btn-ghost btn-sm">Törlés</Link>
        )}
      </form>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Szerviz / Email</th>
              <th style={th}>Csomag</th>
              <th style={th}>Státusz</th>
              <th style={th}>Trial vége</th>
              <th style={th}>Period vége</th>
              <th style={th}>Frissítve</th>
              <th style={th}>Stripe</th>
            </tr>
          </thead>
          <tbody>
            {subs.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs találat.
                </td>
              </tr>
            )}
            {subs.map(s => (
              <tr key={s.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={td}>
                  <div style={{ fontWeight: 600 }}>{s.user.company || s.user.name || '—'}</div>
                  <div style={{ color: 'var(--text2)', fontSize: '0.75rem' }}>{s.user.email}</div>
                </td>
                <td style={td}><span style={planBadge(s.plan)}>{s.plan}</span></td>
                <td style={td}><span style={statusBadge(s.status)}>{s.status}</span></td>
                <td style={td}>{new Date(s.trialEndsAt).toLocaleDateString('hu-HU')}</td>
                <td style={td}>
                  {s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString('hu-HU') : '—'}
                </td>
                <td style={td}>{new Date(s.updatedAt).toLocaleDateString('hu-HU')}</td>
                <td style={td}>
                  {s.stripeSubscriptionId ? (
                    <code style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>
                      {s.stripeSubscriptionId.slice(0, 14)}…
                    </code>
                  ) : (
                    <span style={{ color: 'var(--text2)', fontSize: '0.75rem' }}>—</span>
                  )}
                  {s.cancelAtPeriodEnd && (
                    <div style={{ fontSize: '0.65rem', color: '#f59e0b', marginTop: 2 }}>cancel at period end</div>
                  )}
                  {s.pendingPlan && (
                    <div style={{ fontSize: '0.65rem', color: '#f59e0b', marginTop: 2 }}>
                      → {s.pendingPlan}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 16, justifyContent: 'center' }}>
          {page > 1 && (
            <Link href={buildHref({ page: page - 1 })} className="btn btn-ghost btn-sm">
              <Icon name="arrow-left" size={12} /> Előző
            </Link>
          )}
          <span style={{ alignSelf: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            {page} / {totalPages} oldal
          </span>
          {page < totalPages && (
            <Link href={buildHref({ page: page + 1 })} className="btn btn-ghost btn-sm">
              Következő <Icon name="arrow-right" size={12} />
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

const th: React.CSSProperties = {
  padding: '0.65rem 1rem',
  textAlign: 'left',
  fontWeight: 600,
  fontSize: '0.7rem',
  textTransform: 'uppercase',
  letterSpacing: 0.4,
  color: 'var(--text2)',
}

const td: React.CSSProperties = {
  padding: '0.6rem 1rem',
  color: 'var(--text)',
  verticalAlign: 'top',
}

function planBadge(plan: string): React.CSSProperties {
  const map: Record<string, { bg: string; fg: string }> = {
    TRIAL: { bg: 'rgba(100,116,139,0.15)', fg: '#94a3b8' },
    VIDEOCHECK: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    PROFESSIONAL: { bg: 'rgba(168,85,247,0.12)', fg: '#a855f7' },
    PREMIUM: { bg: 'rgba(245,158,11,0.15)', fg: '#f59e0b' },
  }
  const c = map[plan] || { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' }
  return {
    background: c.bg,
    color: c.fg,
    padding: '2px 8px',
    borderRadius: 4,
    fontSize: '0.7rem',
    fontWeight: 600,
    display: 'inline-block',
  }
}

function statusBadge(status: string): React.CSSProperties {
  const map: Record<string, { bg: string; fg: string }> = {
    ACTIVE: { bg: 'rgba(34,197,94,0.12)', fg: '#22c55e' },
    TRIAL: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    PAST_DUE: { bg: 'rgba(245,158,11,0.15)', fg: '#f59e0b' },
    CANCELED: { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' },
    EXPIRED: { bg: 'rgba(239,68,68,0.18)', fg: '#fca5a5' },
  }
  const c = map[status] || { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' }
  return {
    background: c.bg,
    color: c.fg,
    padding: '2px 8px',
    borderRadius: 4,
    fontSize: '0.7rem',
    fontWeight: 600,
    display: 'inline-block',
  }
}
