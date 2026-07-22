import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

interface Props {
  searchParams: Promise<{ type?: string; q?: string; page?: string }>
}

const PAGE_SIZE = 50

// Audit log action típusok, amelyek email/SMS küldéssel járnak
const EMAIL_ACTIONS = [
  'PASSWORD_RESET',
  'USER_PASSWORD_RESET',
  'INVITE_SEND',
  'INVOICE_SEND',
  // Felvétel kiküldés is email (de a sima 'CREATE'/'STATUS_CHANGE' nem mindig az)
]

export default async function AdminCommunicationsPage({ searchParams }: Props) {
  await requireAdminPage()
  const params = await searchParams
  const typeFilter = (params.type || '').toUpperCase()
  const q = (params.q || '').slice(0, 200).trim()
  const page = Math.max(1, Math.min(10000, parseInt(params.page || '1', 10) || 1))

  const where: Record<string, unknown> = {
    action: { in: EMAIL_ACTIONS },
  }
  if (typeFilter && EMAIL_ACTIONS.includes(typeFilter)) {
    where.action = typeFilter
  }
  if (q) {
    where.actorEmail = { startsWith: q.toLowerCase(), mode: 'insensitive' }
  }

  const [logs, total, last24hStats] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        action: { in: EMAIL_ACTIONS },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      _count: { _all: true },
    }),
  ])

  const statsMap = new Map<string, number>(last24hStats.map(s => [s.action, s._count._all]))
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const merged = { type: typeFilter, q, page, ...overrides }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== '' && v !== 0) qs.set(k, String(v))
    }
    return `/admin/communications?${qs.toString()}`
  }

  return (
    <div>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: '0 0 0.5rem' }}>
        <Icon name="mail" size={20} /> Email / SMS log
      </h1>
      <p style={{ color: 'var(--text2)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
        A rendszer által kiküldött tranzakciós email-ek és SMS-ek audit log-alapú megjelenítése.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
        {EMAIL_ACTIONS.map(action => {
          const c = statsMap.get(action) ?? 0
          return (
            <div key={action} className="card" style={{ padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                {actionLabel(action)}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 700 }}>
                {c.toLocaleString('hu-HU')}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>elmúlt 24 óra</div>
            </div>
          )
        })}
      </div>

      <form method="GET" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Küldő email (prefix)"
          className="input"
          style={{ minWidth: 240 }}
          maxLength={200}
        />
        <select name="type" defaultValue={typeFilter} className="input" style={{ minWidth: 180 }}>
          <option value="">Összes típus</option>
          {EMAIL_ACTIONS.map(a => <option key={a} value={a}>{actionLabel(a)}</option>)}
        </select>
        <button type="submit" className="btn btn-primary btn-sm">Szűrés</button>
        {(q || typeFilter) && (
          <Link href="/admin/communications" className="btn btn-ghost btn-sm">Törlés</Link>
        )}
      </form>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              <th style={th}>Időpont</th>
              <th style={th}>Típus</th>
              <th style={th}>Küldő</th>
              <th style={th}>Részletek</th>
              <th style={th}>IP</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr>
                <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs találat.
                </td>
              </tr>
            )}
            {logs.map(log => (
              <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={td}>
                  <div style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {new Date(log.createdAt).toLocaleString('hu-HU')}
                  </div>
                </td>
                <td style={td}>
                  <span style={typeBadge(log.action)}>{actionLabel(log.action)}</span>
                </td>
                <td style={td}>
                  <div style={{ fontSize: '0.8rem' }}>{log.actorEmail || '—'}</div>
                </td>
                <td style={td}>
                  <DetailsView raw={log.details} />
                </td>
                <td style={td}>
                  <code style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>{log.ip || '—'}</code>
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
            {page} / {totalPages} oldal ({total.toLocaleString('hu-HU')} esemény)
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

function DetailsView({ raw }: { raw: string | null }) {
  if (!raw) return <span style={{ color: 'var(--text2)' }}>—</span>
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = JSON.parse(raw)
  } catch {
    return <code style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>{raw.slice(0, 100)}</code>
  }
  if (!parsed) return <span>—</span>
  const target = (parsed.targetEmail as string) || (parsed.email as string) || (parsed.recipient as string)
  return (
    <div style={{ fontSize: '0.75rem' }}>
      {target && <div>címzett: <strong>{target}</strong></div>}
      {typeof parsed.emailSent === 'boolean' && (
        <div style={{ color: parsed.emailSent ? '#22c55e' : '#ef4444', fontSize: '0.7rem' }}>
          {parsed.emailSent ? '✓ küldés sikeres' : '✗ küldés sikertelen'}
        </div>
      )}
    </div>
  )
}

function actionLabel(action: string): string {
  switch (action) {
    case 'PASSWORD_RESET': return 'Jelszó reset'
    case 'USER_PASSWORD_RESET': return 'Admin jelszó reset'
    case 'INVITE_SEND': return 'Meghívó'
    case 'INVOICE_SEND': return 'Számla'
    default: return action
  }
}

function typeBadge(action: string): React.CSSProperties {
  const map: Record<string, { bg: string; fg: string }> = {
    PASSWORD_RESET: { bg: 'var(--accent-soft)', fg: 'var(--accent)' },
    USER_PASSWORD_RESET: { bg: 'rgba(239,68,68,0.18)', fg: '#fca5a5' },
    INVITE_SEND: { bg: 'rgba(34,197,94,0.12)', fg: '#22c55e' },
    INVOICE_SEND: { bg: 'rgba(168,85,247,0.12)', fg: '#a855f7' },
  }
  const c = map[action] || { bg: 'rgba(100,116,139,0.18)', fg: '#94a3b8' }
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
