// Biztonsági Audit Napló — jogi viták esetén lekérhető, dátumra lebontva.
// Tartalmaz minden biztonsági releváns eseményt: JWT sértés, tenant izoláció,
// rate limit, jogosultság-megtagadás, bejelentkezési hibák.
// Az AuditLog append-only (nem módosítható), timestamp mikrosec pontossággal.

import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import PrintButton from './_components/PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Biztonsági Audit Napló — Admin' }

const SECURITY_ACTIONS = [
  'JWT_VIOLATION',
  'TENANT_ISOLATION_VIOLATION',
  'RATE_LIMIT_BREACH',
  'SECURITY_ALERT',
  'LOGIN_FAIL',
  'ADMIN_LOGIN_FAIL',
  'ADMIN_OTP_FAIL',
  'PERMISSION_DENY',
  'PERMISSION_CHANGE',
  'USER_DEACTIVATE',
  'USER_REACTIVATE',
  'PASSWORD_CHANGE',
  'PASSWORD_RESET',
] as const

type SecurityAction = (typeof SECURITY_ACTIONS)[number]

const ACTION_LABELS: Record<string, string> = {
  JWT_VIOLATION:              'JWT szabálysértés',
  TENANT_ISOLATION_VIOLATION: 'Tenant-izolációs sértés',
  RATE_LIMIT_BREACH:          'Rate limit breach',
  SECURITY_ALERT:             'Biztonsági riasztás',
  LOGIN_FAIL:                 'Bejelentkezés sikertelen',
  ADMIN_LOGIN_FAIL:           'Admin belépés sikertelen',
  ADMIN_OTP_FAIL:             'Admin OTP sikertelen',
  PERMISSION_DENY:            'Hozzáférés megtagadva',
  PERMISSION_CHANGE:          'Jogosultság változás',
  USER_DEACTIVATE:            'Felhasználó deaktiválva',
  USER_REACTIVATE:            'Felhasználó újraaktiválva',
  PASSWORD_CHANGE:            'Jelszó megváltoztatva',
  PASSWORD_RESET:             'Jelszó visszaállítva',
}

const ACTION_SEVERITY: Record<string, 'critical' | 'high' | 'medium' | 'low'> = {
  JWT_VIOLATION:              'critical',
  TENANT_ISOLATION_VIOLATION: 'critical',
  RATE_LIMIT_BREACH:          'high',
  SECURITY_ALERT:             'high',
  ADMIN_LOGIN_FAIL:           'high',
  ADMIN_OTP_FAIL:             'high',
  LOGIN_FAIL:                 'medium',
  PERMISSION_DENY:            'medium',
  PERMISSION_CHANGE:          'medium',
  USER_DEACTIVATE:            'medium',
  USER_REACTIVATE:            'low',
  PASSWORD_CHANGE:            'low',
  PASSWORD_RESET:             'low',
}

const SEV_COLOR = { critical: '#dc2626', high: '#d97706', medium: '#2563eb', low: '#16a34a' }
const SEV_BG    = { critical: 'rgba(220,38,38,.12)', high: 'rgba(217,119,6,.12)', medium: 'rgba(37,99,235,.12)', low: 'rgba(22,163,74,.12)' }
const SEV_LABEL = { critical: 'KRITIKUS', high: 'MAGAS', medium: 'KÖZEPES', low: 'ALACSONY' }

interface PageProps {
  searchParams: Promise<{
    from?: string
    to?: string
    action?: string
    page?: string
  }>
}

const ROW_LIMIT = 5000   // max sorok jogi exporthoz
const PAGE_SIZE = 200    // oldalankénti sorok

const th: CSSProperties = {
  textAlign: 'left', color: 'var(--text2)', fontWeight: 600,
  padding: '5px 10px', fontSize: '0.67rem', letterSpacing: '.3px',
  borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
}

function isoToDate(s: string | undefined, fallback: Date): Date {
  if (!s) return fallback
  const d = new Date(s)
  return isNaN(d.getTime()) ? fallback : d
}

export default async function SecurityAuditPage({ searchParams }: PageProps) {
  await requireAdminPage()

  const sp = await searchParams
  const defaultTo = new Date()
  const defaultFrom = new Date(defaultTo.getTime() - 30 * 24 * 60 * 60 * 1000)

  const toDate   = isoToDate(sp.to,   defaultTo)
  const fromDate = isoToDate(sp.from, defaultFrom)
  // to: nap vége (23:59:59.999)
  toDate.setHours(23, 59, 59, 999)
  fromDate.setHours(0, 0, 0, 0)

  const actionFilter = SECURITY_ACTIONS.includes(sp.action as SecurityAction)
    ? sp.action as SecurityAction
    : undefined

  const page = Math.max(1, parseInt(sp.page ?? '1', 10))

  const where = {
    action: actionFilter ? actionFilter : { in: [...SECURITY_ACTIONS] as string[] },
    createdAt: { gte: fromDate, lte: toDate },
  }

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        userId: true,
        workshopId: true,
        actorEmail: true,
        ip: true,
        userAgent: true,
        details: true,
        createdAt: true,
      },
    }),
  ])

  // Nap szerinti csoportosítás (jogi dokumentáláshoz)
  const byDay = new Map<string, typeof logs>()
  for (const log of logs) {
    const dayKey = log.createdAt.toISOString().slice(0, 10) // YYYY-MM-DD
    if (!byDay.has(dayKey)) byDay.set(dayKey, [])
    byDay.get(dayKey)!.push(log)
  }
  const sortedDays = [...byDay.keys()].sort((a, b) => b.localeCompare(a))

  const totalPages = Math.ceil(total / PAGE_SIZE)

  function buildHref(overrides: Record<string, string | number | undefined>) {
    const base: Record<string, string | number | undefined> = {
      from: fromDate.toISOString().slice(0, 10),
      to: toDate.toISOString().slice(0, 10),
      action: actionFilter ?? '',
      page,
      ...overrides,
    }
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(base)) {
      if (v !== undefined && v !== '' && String(v) !== '') qs.set(k, String(v))
    }
    return `/admin/audit/security?${qs.toString()}`
  }

  const exportHref = `/api/admin/audit/security/export?from=${fromDate.toISOString().slice(0, 10)}&to=${toDate.toISOString().slice(0, 10)}${actionFilter ? `&action=${actionFilter}` : ''}`

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Link href="/admin/audit" style={{ color: 'var(--text2)', fontSize: '0.78rem', textDecoration: 'none' }}>
              ← Audit napló
            </Link>
          </div>
          <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)' }}>
            Biztonsági Audit Napló
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text2)', lineHeight: 1.5 }}>
            Jogi viták esetén lekérhető, dátumra lebontva · Az AuditLog append-only, nem módosítható
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a
            href={exportHref}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: '#22c55e18', border: '1px solid #22c55e40', fontSize: '0.78rem', fontWeight: 600, color: '#22c55e', textDecoration: 'none' }}
          >
            <Icon name="download" size={14} /> CSV letöltés
          </a>
          <PrintButton />
        </div>
      </div>

      {/* Jogi nyilatkozat */}
      <div style={{ padding: '0.65rem 0.9rem', background: 'rgba(37,99,235,.07)', border: '1px solid rgba(37,99,235,.2)', borderRadius: 8, fontSize: '0.75rem', color: 'var(--text2)', marginBottom: '1.25rem', lineHeight: 1.6 }}>
        <strong style={{ color: 'var(--text)' }}>Jogi felhasználás:</strong> Ez a napló tartalmaz minden biztonsági szempontból releváns eseményt az adott időszakban.
        Minden bejegyzés az eredeti adatbázis-rekordot tükrözi (UUID elsődleges kulcs, szerver oldali timestamp).
        A CSV export teljes körű adatot tartalmaz: időpont, felhasználó, IP, user agent, details.
        Az AuditLog tábla append-only — bejegyzések nem módosíthatók, csak hozzáadhatók.
      </div>

      {/* Szűrők */}
      <form method="GET" style={{ display: 'flex', gap: 10, marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text2)', marginBottom: 4 }}>Időszak kezdete</label>
          <input
            type="date"
            name="from"
            defaultValue={fromDate.toISOString().slice(0, 10)}
            className="input"
            style={{ fontSize: '0.82rem' }}
            max={toDate.toISOString().slice(0, 10)}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text2)', marginBottom: 4 }}>Időszak vége</label>
          <input
            type="date"
            name="to"
            defaultValue={toDate.toISOString().slice(0, 10)}
            className="input"
            style={{ fontSize: '0.82rem' }}
            min={fromDate.toISOString().slice(0, 10)}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.68rem', color: 'var(--text2)', marginBottom: 4 }}>Eseménytípus</label>
          <select name="action" defaultValue={actionFilter ?? ''} className="input" style={{ fontSize: '0.82rem', minWidth: 220 }}>
            <option value="">Összes biztonsági esemény</option>
            {SECURITY_ACTIONS.map(a => (
              <option key={a} value={a}>{ACTION_LABELS[a]} ({a})</option>
            ))}
          </select>
        </div>
        <input type="hidden" name="page" value="1" />
        <button type="submit" className="btn btn-primary btn-sm">Szűrés</button>
        <a href="/admin/audit/security" className="btn btn-ghost btn-sm" style={{ textDecoration: 'none' }}>
          Alapértelmezett (30 nap)
        </a>
      </form>

      {/* Összesítő */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '0.82rem', color: 'var(--text2)' }}>
          <strong style={{ color: 'var(--text)' }}>{total.toLocaleString('hu-HU')}</strong> esemény{' '}
          <span>{fromDate.toLocaleDateString('hu-HU')} — {toDate.toLocaleDateString('hu-HU')}</span>
          {total > ROW_LIMIT && (
            <span style={{ color: '#d97706', marginLeft: 8 }}>
              (max {ROW_LIMIT.toLocaleString('hu-HU')} a nézetben — CSV exportban mind)
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['critical', 'high', 'medium', 'low'] as const).map(sev => {
            const count = logs.filter(l => ACTION_SEVERITY[l.action] === sev).length
            if (count === 0) return null
            return (
              <span key={sev} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 4, background: SEV_BG[sev], color: SEV_COLOR[sev], fontSize: '0.7rem', fontWeight: 700 }}>
                {SEV_LABEL[sev]}: {count}
              </span>
            )
          })}
        </div>
      </div>

      {/* Dátum szerinti csoportok */}
      {sortedDays.length === 0 ? (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
          <Icon name="check-circle" size={24} style={{ color: '#22c55e', display: 'block', margin: '0 auto 8px' }} />
          Nincs biztonsági esemény a kiválasztott időszakban.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {sortedDays.map(day => {
            const dayLogs = byDay.get(day)!
            const dayDate = new Date(day + 'T00:00:00')
            const actionCounts = dayLogs.reduce<Record<string, number>>((acc, l) => {
              acc[l.action] = (acc[l.action] ?? 0) + 1; return acc
            }, {})
            const hasCritical = dayLogs.some(l => ACTION_SEVERITY[l.action] === 'critical')
            const hasHigh = dayLogs.some(l => ACTION_SEVERITY[l.action] === 'high')
            const dayBorderColor = hasCritical ? 'rgba(220,38,38,.35)' : hasHigh ? 'rgba(217,119,6,.25)' : 'var(--border)'

            return (
              <div key={day} style={{ background: 'var(--card)', border: `1px solid ${dayBorderColor}`, borderRadius: 10, overflow: 'hidden' }}>
                {/* Nap fejléc */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: hasCritical ? 'rgba(220,38,38,.05)' : 'var(--surface2)', gap: '1rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text)' }}>
                        {dayDate.toLocaleDateString('hu-HU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text2)', marginTop: 2 }}>
                        {dayLogs.length} esemény
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(actionCounts)
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 5)
                        .map(([action, count]) => {
                          const sev = ACTION_SEVERITY[action] ?? 'low'
                          return (
                            <span key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 7px', borderRadius: 4, background: SEV_BG[sev], color: SEV_COLOR[sev], fontSize: '0.65rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                              {ACTION_LABELS[action] ?? action}: {count}
                            </span>
                          )
                        })}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>
                    {dayDate.toISOString().slice(0, 10)}
                  </div>
                </div>

                {/* Eseménytáblázat */}
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                    <thead>
                      <tr>
                        {['IDŐPONT (UTC)', 'ESEMÉNY', 'FELHASZNÁLÓ / EMAIL', 'IP', 'TENANT', 'RÉSZLETEK'].map(h => (
                          <th key={h} style={th}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dayLogs.map(log => {
                        const sev = ACTION_SEVERITY[log.action] ?? 'low'
                        let detailStr = '—'
                        if (log.details) {
                          try {
                            const d = JSON.parse(log.details) as Record<string, unknown>
                            detailStr = (d.description as string | undefined)
                              ?? (d.reason as string | undefined)
                              ?? (d.type as string | undefined)
                              ?? log.details.slice(0, 120)
                          } catch {
                            detailStr = log.details.slice(0, 120)
                          }
                        }
                        return (
                          <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '5px 10px', fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                              {log.createdAt.toISOString().replace('T', ' ').slice(0, 23)}
                            </td>
                            <td style={{ padding: '5px 10px' }}>
                              <span style={{ display: 'inline-block', padding: '1px 6px', borderRadius: 3, fontSize: '0.63rem', fontWeight: 700, background: SEV_BG[sev], color: SEV_COLOR[sev], whiteSpace: 'nowrap' }}>
                                {ACTION_LABELS[log.action] ?? log.action}
                              </span>
                            </td>
                            <td style={{ padding: '5px 10px', fontSize: '0.72rem', color: 'var(--text)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {log.actorEmail ?? log.userId ?? '—'}
                            </td>
                            <td style={{ padding: '5px 10px', fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--text2)' }}>
                              {log.ip ?? '—'}
                            </td>
                            <td style={{ padding: '5px 10px', fontFamily: 'monospace', fontSize: '0.68rem', color: 'var(--text2)', maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {log.workshopId ?? '—'}
                            </td>
                            <td style={{ padding: '5px 10px', fontSize: '0.7rem', color: 'var(--text2)', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.details ?? ''}>
                              {detailStr}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Lapozás */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', marginTop: '1.25rem', fontSize: '0.78rem' }}>
          {page > 1 && (
            <Link href={buildHref({ page: page - 1 })} style={{ padding: '0.4rem 0.8rem', borderRadius: 6, background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', textDecoration: 'none' }}>
              ← Előző
            </Link>
          )}
          <span style={{ color: 'var(--text2)' }}>
            {page} / {totalPages} oldal ({total.toLocaleString('hu-HU')} esemény)
          </span>
          {page < totalPages && (
            <Link href={buildHref({ page: page + 1 })} style={{ padding: '0.4rem 0.8rem', borderRadius: 6, background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', textDecoration: 'none' }}>
              Következő →
            </Link>
          )}
        </div>
      )}

      {/* Nyomtatás stílusok */}
      <style>{`
        @media print {
          nav, header, .btn, form, a[href] { display: none !important; }
          body { background: white !important; color: black !important; }
          [style*="var(--card)"] { background: white !important; border: 1px solid #ccc !important; }
          [style*="var(--text2)"] { color: #555 !important; }
          [style*="var(--text)"] { color: black !important; }
          [style*="var(--border)"] { border-color: #ccc !important; }
        }
      `}</style>
    </div>
  )
}
