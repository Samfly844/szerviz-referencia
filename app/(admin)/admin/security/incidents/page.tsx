import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import Link from 'next/link'
import type { CSSProperties } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Incidensek — Admin Biztonság' }

const SEV_LABEL: Record<string, string> = {
  CRITICAL: 'KRITIKUS', HIGH: 'MAGAS', MEDIUM: 'KÖZEPES', LOW: 'ALACSONY', UNKNOWN: '—',
}
const SEV_COLOR: Record<string, string> = {
  CRITICAL: '#dc2626', HIGH: '#d97706', MEDIUM: '#2563eb', LOW: '#16a34a', UNKNOWN: '#94a3b8',
}
const SEV_BG: Record<string, string> = {
  CRITICAL: 'rgba(220,38,38,.12)', HIGH: 'rgba(217,119,6,.12)',
  MEDIUM: 'rgba(37,99,235,.12)', LOW: 'rgba(22,163,74,.12)', UNKNOWN: 'rgba(148,163,184,.12)',
}
const TYPE_LABELS: Record<string, string> = {
  JWT_ALGORITHM_TAMPERING: 'JWT algoritmus-manipuláció',
  TENANT_ISOLATION_VIOLATION: 'Tenant izolációs sértés',
  ADMIN_BRUTE_FORCE: 'Admin brute force',
  BRUTE_FORCE_IP: 'Brute force (IP)',
  ACCOUNT_TARGETED_ATTACK: 'Fiók-célzott támadás',
  DDOS_PATTERN: 'DDoS / scraping minta',
  PRIVILEGE_ESCALATION_ATTEMPT: 'Jogosultság-eszkaláció',
  MASS_DATA_DELETION: 'Tömeges adattörlés',
  MASS_DATA_EXPORT: 'Tömeges adatexport',
}

const th: CSSProperties = {
  textAlign: 'left', color: 'var(--text2)', fontWeight: 600,
  padding: '6px 10px', fontSize: '0.68rem', letterSpacing: '.3px',
  borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
}

interface PageProps {
  searchParams: Promise<{ severity?: string; page?: string }>
}

export default async function IncidentsPage({ searchParams }: PageProps) {
  await requireAdminPage()

  const sp = await searchParams
  const severityFilter = sp.severity?.toUpperCase()
  const page = Math.max(1, parseInt(sp.page ?? '1', 10))
  const perPage = 30

  const VALID_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
  const activeSev = VALID_SEVERITIES.includes(severityFilter ?? '') ? severityFilter : undefined

  // Fetch incidents (SECURITY_ALERT entries)
  const whereClause = {
    action: 'SECURITY_ALERT' as const,
    ...(activeSev
      ? { details: { contains: `"severity":"${activeSev}"` } }
      : {}),
  }

  const [total, incidents, countBySev] = await Promise.all([
    prisma.auditLog.count({ where: whereClause }),
    prisma.auditLog.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * perPage,
      take: perPage,
      select: {
        id: true,
        details: true,
        ip: true,
        userId: true,
        actorEmail: true,
        createdAt: true,
        workshopId: true,
      },
    }),
    // Count by severity (all time)
    prisma.auditLog.findMany({
      where: { action: 'SECURITY_ALERT' },
      select: { details: true },
    }),
  ])

  // Aggregate severity counts client-side (avoids raw SQL)
  const sevCounts = countBySev.reduce<Record<string, number>>((acc, r) => {
    try {
      const s = (JSON.parse(r.details ?? '{}') as { severity?: string }).severity ?? 'UNKNOWN'
      acc[s] = (acc[s] ?? 0) + 1
    } catch { /* skip */ }
    return acc
  }, {})

  const totalPages = Math.ceil(total / perPage)

  const parseD = (det: string | null) => {
    try { return JSON.parse(det ?? '{}') as Record<string, unknown> } catch { return {} }
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Link href="/admin/security" style={{ color: 'var(--text2)', fontSize: '0.78rem', textDecoration: 'none' }}>
              ← Vissza
            </Link>
          </div>
          <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: 'var(--text)' }}>
            Biztonsági incidensek
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text2)' }}>
            Összes SECURITY_ALERT audit bejegyzés · {total} incidens
          </p>
        </div>
      </div>

      {/* Severity filter + summary */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.78rem', color: 'var(--text2)' }}>Szűrés:</span>
        {[undefined, 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map(sev => {
          const isActive = sev === activeSev || (sev === undefined && !activeSev)
          const count = sev ? (sevCounts[sev] ?? 0) : total
          const color = sev ? SEV_COLOR[sev] : 'var(--text)'
          const bg = sev && isActive ? SEV_BG[sev] : isActive ? 'var(--card)' : 'transparent'
          const href = sev ? `/admin/security/incidents?severity=${sev}` : '/admin/security/incidents'
          return (
            <Link
              key={sev ?? 'all'}
              href={href}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '0.35rem 0.7rem', borderRadius: 6, fontSize: '0.75rem',
                fontWeight: isActive ? 700 : 500,
                color: isActive ? color : 'var(--text2)',
                background: bg,
                border: `1px solid ${isActive ? (sev ? SEV_COLOR[sev] : 'var(--border)') : 'var(--border)'}`,
                textDecoration: 'none',
              }}
            >
              {sev ? SEV_LABEL[sev] : 'Mind'}
              <span style={{ background: 'var(--bg)', borderRadius: 4, padding: '0 4px', fontSize: '0.65rem' }}>
                {count}
              </span>
            </Link>
          )
        })}
      </div>

      {/* Incidents table */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', marginBottom: '1rem' }}>
        {incidents.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            <Icon name="check-circle" size={24} style={{ color: '#22c55e', marginBottom: 8, display: 'block', margin: '0 auto 8px' }} />
            Nincs incidens a kiválasztott szűrőkkel.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr>
                  {['IDŐPONT', 'SÚLYOSSÁG', 'TÍPUS', 'IP', 'USER / EMAIL', 'DARAB / ABLAK', ''].map(h => (
                    <th key={h} style={th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {incidents.map(inc => {
                  const d = parseD(inc.details)
                  const sev = (d.severity as string | undefined) ?? 'UNKNOWN'
                  const type = (d.type as string | undefined) ?? ''
                  const title = (d.title as string | undefined) ?? type
                  const count = d.count as number | undefined
                  const windowMinutes = d.windowMinutes as number | undefined
                  return (
                    <tr key={inc.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text2)' }}>
                        {new Date(inc.createdAt).toLocaleString('hu-HU')}
                      </td>
                      <td style={{ padding: '7px 10px' }}>
                        <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: 4, fontSize: '0.65rem', fontWeight: 700, background: SEV_BG[sev] ?? SEV_BG.UNKNOWN, color: SEV_COLOR[sev] ?? SEV_COLOR.UNKNOWN }}>
                          {SEV_LABEL[sev] ?? sev}
                        </span>
                      </td>
                      <td style={{ padding: '7px 10px', color: 'var(--text)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {TYPE_LABELS[type] ?? title}
                      </td>
                      <td style={{ padding: '7px 10px', fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text2)' }}>
                        {inc.ip ?? (d.ip as string | undefined) ?? '—'}
                      </td>
                      <td style={{ padding: '7px 10px', fontSize: '0.7rem', color: 'var(--text2)', maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {inc.actorEmail ?? (d.email as string | undefined) ?? inc.userId ?? (d.userId as string | undefined) ?? '—'}
                      </td>
                      <td style={{ padding: '7px 10px', fontSize: '0.7rem', color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                        {count !== undefined ? `${count}× / ${windowMinutes}p` : '—'}
                      </td>
                      <td style={{ padding: '7px 10px' }}>
                        <Link
                          href={`/admin/security/incidents/${inc.id}`}
                          style={{ fontSize: '0.72rem', color: '#3b82f6', textDecoration: 'none', fontWeight: 600 }}
                        >
                          Részletek →
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', fontSize: '0.78rem' }}>
          {page > 1 && (
            <Link
              href={`/admin/security/incidents?${activeSev ? `severity=${activeSev}&` : ''}page=${page - 1}`}
              style={{ padding: '0.4rem 0.8rem', borderRadius: 6, background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', textDecoration: 'none' }}
            >
              ← Előző
            </Link>
          )}
          <span style={{ color: 'var(--text2)' }}>
            {page} / {totalPages} oldal ({total} incidens)
          </span>
          {page < totalPages && (
            <Link
              href={`/admin/security/incidents?${activeSev ? `severity=${activeSev}&` : ''}page=${page + 1}`}
              style={{ padding: '0.4rem 0.8rem', borderRadius: 6, background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', textDecoration: 'none' }}
            >
              Következő →
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
