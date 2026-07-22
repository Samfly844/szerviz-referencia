import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<{ q?: string; plan?: string; page?: string }>
}

const PAGE_SIZE = 30

export default async function AdminWorkshopsPage({ searchParams }: Props) {
  await requireAdminPage()
  const params = await searchParams
  const q = (params.q || '').slice(0, 200).trim()
  const planFilter = (params.plan || '').toUpperCase()
  const page = Math.max(1, Math.min(10000, parseInt(params.page || '1', 10) || 1))

  // Egy "workshop" = egy OWNER user. A munkatársak workshopId-vel kapcsolódnak.
  const where: Record<string, unknown> = { role: 'OWNER' }
  if (q) {
    where.OR = [
      { email: { startsWith: q.toLowerCase(), mode: 'insensitive' } },
      { company: { startsWith: q, mode: 'insensitive' } },
      { name: { startsWith: q, mode: 'insensitive' } },
    ]
  }
  if (planFilter && ['TRIAL', 'VIDEOCHECK', 'PROFESSIONAL', 'PREMIUM'].includes(planFilter)) {
    where.subscription = { plan: planFilter }
  }

  const [owners, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true,
        email: true,
        name: true,
        company: true,
        createdAt: true,
        deactivatedAt: true,
        subscription: {
          select: { plan: true, status: true, trialEndsAt: true, currentPeriodEnd: true },
        },
        _count: {
          select: { felvetelek: true, autok: true },
        },
      },
    }),
    prisma.user.count({ where }),
  ])

  // Dolgozók száma per OWNER
  const ownerIds = owners.map(o => o.id)
  const employees = ownerIds.length
    ? await prisma.user.groupBy({
        by: ['workshopId'],
        where: { workshopId: { in: ownerIds } },
        _count: { _all: true },
      })
    : []
  const employeeCountMap = new Map<string, number>(
    employees.map(e => [e.workshopId!, e._count._all]),
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const merged = { q, plan: planFilter, page, ...overrides }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== 0) qs.set(k, String(v))
    }
    return `/admin/workshops?${qs.toString()}`
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: 0 }}>
          <Icon name="briefcase" size={20} /> Szervizek
        </h1>
        <div style={{ color: 'var(--text2)', fontSize: '0.85rem' }}>
          Összesen: <strong>{total.toLocaleString('hu-HU')}</strong>
        </div>
      </div>

      <form method="GET" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Email / cég / név (prefix)"
          className="input"
          style={{ minWidth: 240 }}
          maxLength={200}
        />
        <select name="plan" defaultValue={planFilter} className="input" style={{ minWidth: 140 }}>
          <option value="">Összes csomag</option>
          <option value="TRIAL">Trial</option>
          <option value="VIDEOCHECK">VideoCheck</option>
          <option value="PROFESSIONAL">Professional</option>
          <option value="PREMIUM">Premium</option>
        </select>
        <button type="submit" className="btn btn-primary btn-sm">Keresés</button>
        {(q || planFilter) && (
          <Link href="/admin/workshops" className="btn btn-ghost btn-sm">Törlés</Link>
        )}
      </form>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Szerviz / Email</th>
              <th style={th}>Csomag</th>
              <th style={th}>Felvételek</th>
              <th style={th}>Autók</th>
              <th style={th}>Dolgozók</th>
              <th style={th}>Regisztrált</th>
              <th style={th}>Állapot</th>
            </tr>
          </thead>
          <tbody>
            {owners.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs találat.
                </td>
              </tr>
            )}
            {owners.map(o => {
              const empCount = employeeCountMap.get(o.id) ?? 0
              const sub = o.subscription
              return (
                <tr key={o.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={td}>
                    <div style={{ fontWeight: 600 }}>{o.company || o.name || '—'}</div>
                    <div style={{ color: 'var(--text2)', fontSize: '0.75rem' }}>{o.email}</div>
                  </td>
                  <td style={td}>
                    {sub ? (
                      <div>
                        <span style={planBadge(sub.plan)}>{sub.plan}</span>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text2)', marginTop: 2 }}>
                          {sub.status}
                        </div>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text2)' }}>—</span>
                    )}
                  </td>
                  <td style={td}>{o._count.felvetelek.toLocaleString('hu-HU')}</td>
                  <td style={td}>{o._count.autok.toLocaleString('hu-HU')}</td>
                  <td style={td}>{empCount.toLocaleString('hu-HU')}</td>
                  <td style={td}>{new Date(o.createdAt).toLocaleDateString('hu-HU')}</td>
                  <td style={td}>
                    {o.deactivatedAt ? (
                      <span style={{ color: '#ef4444', fontSize: '0.75rem', fontWeight: 600 }}>Deaktivált</span>
                    ) : (
                      <span style={{ color: '#22c55e', fontSize: '0.75rem', fontWeight: 600 }}>Aktív</span>
                    )}
                  </td>
                </tr>
              )
            })}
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
