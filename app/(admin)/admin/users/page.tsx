import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import UserRowActions from './UserRowActions'
import { roleLabel } from '@/lib/rbac'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>
}

const PAGE_SIZE = 50

export default async function AdminUsersPage({ searchParams }: Props) {
  const session = await requireAdminPage()
  const params = await searchParams
  const q = (params.q || '').slice(0, 200).trim()
  const status = (params.status === 'active' || params.status === 'deactivated') ? params.status : 'all'
  const page = Math.max(1, Math.min(10000, parseInt(params.page || '1', 10) || 1))

  const where: Record<string, unknown> = {}
  if (q) {
    where.OR = [
      { email: { startsWith: q.toLowerCase(), mode: 'insensitive' } },
      { company: { startsWith: q, mode: 'insensitive' } },
      { name: { startsWith: q, mode: 'insensitive' } },
    ]
  }
  if (status === 'active') where.deactivatedAt = null
  if (status === 'deactivated') where.deactivatedAt = { not: null }

  const [users, total] = await Promise.all([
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
        role: true,
        workshopId: true,
        createdAt: true,
        emailVerifiedAt: true,
        deactivatedAt: true,
        deactivatedBy: true,
        deactivatedReason: true,
      },
    }),
    prisma.user.count({ where }),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const merged = { q, status, page, ...overrides }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v))
    }
    return `/admin/users?${qs.toString()}`
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: 0 }}>
          Felhasználók
        </h1>
        <div style={{ color: 'var(--text2)', fontSize: '0.85rem' }}>
          Összesen: <strong>{total.toLocaleString('hu-HU')}</strong>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 16, borderBottom: '1px solid var(--border)' }}>
        <Link href={buildHref({ status: 'all', page: 1 })} style={tabStyle(status === 'all')}>
          Összes
        </Link>
        <Link href={buildHref({ status: 'active', page: 1 })} style={tabStyle(status === 'active')}>
          Aktív
        </Link>
        <Link href={buildHref({ status: 'deactivated', page: 1 })} style={tabStyle(status === 'deactivated')}>
          Deaktivált
        </Link>
      </div>

      <form method="GET" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {status !== 'all' && <input type="hidden" name="status" value={status} />}
        <input
          name="q"
          defaultValue={q}
          placeholder="Email / cég / név (prefix)"
          className="input"
          style={{ minWidth: 280 }}
          maxLength={200}
        />
        <button type="submit" className="btn btn-primary btn-sm">Keresés</button>
        {q && (
          <Link href={buildHref({ q: '', page: 1 })} className="btn btn-ghost btn-sm">
            Törlés
          </Link>
        )}
      </form>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Email</th>
              <th style={th}>Név / Cég</th>
              <th style={th}>Szerep</th>
              <th style={th}>Regisztrált</th>
              <th style={th}>Állapot</th>
              <th style={{ ...th, textAlign: 'right' }}>Művelet</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs találat.
                </td>
              </tr>
            )}
            {users.map(u => {
              const isSelf = u.id === session.userId
              const isAdmin = u.role === 'SUPERADMIN'
              return (
                <tr key={u.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={td}>
                    <div style={{ fontWeight: 600 }}>{u.email}</div>
                    {!u.emailVerifiedAt && (
                      <div style={{ fontSize: '0.7rem', color: '#f59e0b' }}>email nem megerősített</div>
                    )}
                  </td>
                  <td style={td}>
                    <div>{u.name || '—'}</div>
                    {u.company && <div style={{ color: 'var(--text2)', fontSize: '0.75rem' }}>{u.company}</div>}
                  </td>
                  <td style={td}>
                    <span style={roleBadge(u.role)}>{roleLabel(u.role)}</span>
                    {u.workshopId && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text2)', marginTop: 2 }}>
                        workshop: {u.workshopId.slice(0, 8)}
                      </div>
                    )}
                  </td>
                  <td style={td}>{new Date(u.createdAt).toLocaleDateString('hu-HU')}</td>
                  <td style={td}>
                    {u.deactivatedAt ? (
                      <div>
                        <span style={statusBadge('deactivated')}>
                          <Icon name="user-x" size={11} /> Deaktivált
                        </span>
                        <div style={{ color: 'var(--text2)', fontSize: '0.7rem', marginTop: 2 }}>
                          {new Date(u.deactivatedAt).toLocaleString('hu-HU')}
                        </div>
                        {u.deactivatedBy && (
                          <div style={{ color: 'var(--text2)', fontSize: '0.7rem' }}>
                            által: {u.deactivatedBy}
                          </div>
                        )}
                        {u.deactivatedReason && (
                          <div style={{ color: 'var(--text2)', fontSize: '0.7rem', maxWidth: 220 }} title={u.deactivatedReason}>
                            {u.deactivatedReason}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span style={statusBadge('active')}>
                        <Icon name="check-circle" size={11} /> Aktív
                      </span>
                    )}
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}>
                    {isSelf ? (
                      <span style={{ color: 'var(--text2)', fontSize: '0.7rem' }}>saját fiók</span>
                    ) : isAdmin ? (
                      <span style={{ color: 'var(--text2)', fontSize: '0.7rem' }}>védett</span>
                    ) : (
                      <UserRowActions
                        userId={u.id}
                        email={u.email}
                        isDeactivated={u.deactivatedAt !== null}
                        emailVerified={u.emailVerifiedAt !== null}
                      />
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

function tabStyle(active: boolean): React.CSSProperties {
  return {
    padding: '0.55rem 1rem',
    color: active ? 'var(--text)' : 'var(--text2)',
    borderBottom: active ? '2px solid var(--accent2)' : '2px solid transparent',
    fontWeight: active ? 600 : 500,
    fontSize: '0.85rem',
    textDecoration: 'none',
    marginBottom: -1,
  }
}

const ROLE_BADGE_COLORS: Record<string, { bg: string; fg: string }> = {
  OWNER: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  MECHANIC: { bg: 'rgba(168,85,247,0.12)', fg: '#a855f7' },
  RECEPTIONIST: { bg: 'rgba(34,197,94,0.12)', fg: '#22c55e' },
  VIEWER: { bg: 'rgba(100,116,139,0.12)', fg: '#64748b' },
  SUPERADMIN: { bg: 'rgba(239,68,68,0.18)', fg: '#ef4444' },
}

function roleBadge(role: string): React.CSSProperties {
  const c = ROLE_BADGE_COLORS[role] || { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' }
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

function statusBadge(status: 'active' | 'deactivated'): React.CSSProperties {
  const c =
    status === 'active'
      ? { bg: 'rgba(34,197,94,0.12)', fg: '#22c55e' }
      : { bg: 'rgba(239,68,68,0.18)', fg: '#fca5a5' }
  return {
    background: c.bg,
    color: c.fg,
    padding: '2px 8px',
    borderRadius: 4,
    fontSize: '0.7rem',
    fontWeight: 600,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
  }
}
