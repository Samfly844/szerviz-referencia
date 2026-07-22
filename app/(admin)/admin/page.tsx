import Link from 'next/link'
import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'

export const dynamic = 'force-dynamic'

export default async function AdminOverviewPage() {
  await requireAdminPage()

  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000)
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000)

  const [
    totalUsers,
    activeUsers,
    deactivatedUsers,
    newUsersWeek,
    totalFelvetelek,
    felvetelek7d,
    totalAutok,
    totalEmployees,
    activeSubs,
    auditLast24h,
    failedLogins24h,
    adminLogins24h,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { deactivatedAt: null } }),
    prisma.user.count({ where: { deactivatedAt: { not: null } } }),
    prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
    prisma.felvetel.count(),
    prisma.felvetel.count({ where: { createdAt: { gte: weekAgo } } }),
    prisma.auto.count(),
    prisma.user.count({ where: { workshopId: { not: null }, deactivatedAt: null } }),
    prisma.subscription.count({ where: { status: 'ACTIVE' } }),
    prisma.auditLog.count({ where: { createdAt: { gte: dayAgo } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: dayAgo } } }),
    prisma.auditLog.count({ where: { action: 'ADMIN_LOGIN', createdAt: { gte: weekAgo } } }),
  ])

  const recentSecurity = await prisma.auditLog.findMany({
    where: {
      action: { in: ['LOGIN_FAIL', 'ADMIN_LOGIN_FAIL', 'ADMIN_LOGIN', 'USER_DEACTIVATE', 'USER_REACTIVATE'] },
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })

  return (
    <div>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', margin: '0 0 1.25rem' }}>
        Áttekintés
      </h1>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: 12,
          marginBottom: '1.5rem',
        }}
      >
        <Stat label="Összes felhasználó" value={totalUsers} icon="users" />
        <Stat label="Aktív felhasználó" value={activeUsers} icon="check-circle" tone="ok" />
        <Stat label="Deaktivált" value={deactivatedUsers} icon="user-x" tone="warn" />
        <Stat label="Új user (7 nap)" value={newUsersWeek} icon="plus" />
        <Stat label="Aktív munkatárs" value={totalEmployees} icon="users" />
        <Stat label="Aktív előfizetés" value={activeSubs} icon="card" tone="ok" />
        <Stat label="Felvételek összesen" value={totalFelvetelek} icon="video" />
        <Stat label="Felvétel (7 nap)" value={felvetelek7d} icon="video" />
        <Stat label="Autók nyilvántartva" value={totalAutok} icon="car" />
        <Stat label="Audit log (24h)" value={auditLast24h} icon="clipboard" />
        <Stat label="Sikertelen login (24h)" value={failedLogins24h} icon="alert" tone={failedLogins24h > 10 ? 'warn' : undefined} />
        <Stat label="Admin belépés (7 nap)" value={adminLogins24h} icon="shield" />
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1.5rem' }}>
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <strong style={{ fontSize: '0.95rem' }}>Legutóbbi biztonsági események</strong>
          <Link href="/admin/audit?tab=system" style={{ fontSize: '0.8rem', color: 'var(--accent2)' }}>
            Összes megtekintése →
          </Link>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)', textAlign: 'left' }}>
              <th style={th}>Időpont</th>
              <th style={th}>Művelet</th>
              <th style={th}>Email</th>
              <th style={th}>IP</th>
            </tr>
          </thead>
          <tbody>
            {recentSecurity.length === 0 && (
              <tr>
                <td colSpan={4} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text2)' }}>
                  Nincs biztonsági esemény.
                </td>
              </tr>
            )}
            {recentSecurity.map(log => (
              <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={td}>{new Date(log.createdAt).toLocaleString('hu-HU')}</td>
                <td style={td}>{log.action}</td>
                <td style={td}>{log.actorEmail || '—'}</td>
                <td style={{ ...td, fontFamily: 'monospace', fontSize: '0.75rem' }}>{log.ip || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Stat({
  label,
  value,
  icon,
  tone,
}: {
  label: string
  value: number
  icon: 'users' | 'check-circle' | 'user-x' | 'plus' | 'video' | 'clipboard' | 'alert' | 'shield' | 'card' | 'car'
  tone?: 'ok' | 'warn'
}) {
  const color = tone === 'ok' ? '#22c55e' : tone === 'warn' ? '#f59e0b' : 'var(--accent2)'
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '0.85rem 1rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color, fontSize: '0.75rem' }}>
        <Icon name={icon} size={14} />
        <span>{label}</span>
      </div>
      <div style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: 4, color: 'var(--text)' }}>
        {value.toLocaleString('hu-HU')}
      </div>
    </div>
  )
}

const th: React.CSSProperties = {
  padding: '0.65rem 1rem',
  fontWeight: 600,
  fontSize: '0.7rem',
  textTransform: 'uppercase',
  letterSpacing: 0.4,
  color: 'var(--text2)',
}

const td: React.CSSProperties = {
  padding: '0.6rem 1rem',
  color: 'var(--text)',
}
