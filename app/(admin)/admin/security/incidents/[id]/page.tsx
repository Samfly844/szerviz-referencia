import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { CSSProperties } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Incidens részletek — Admin' }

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
const ACTION_LABELS: Record<string, string> = {
  JWT_VIOLATION: 'JWT szabálysértés', LOGIN_FAIL: 'Login fail',
  PERMISSION_DENY: 'Hozzáférés megtagadva', RATE_LIMIT_BREACH: 'Rate limit breach',
  TENANT_ISOLATION_VIOLATION: 'Tenant izolációs sértés', SECURITY_ALERT: 'Biztonsági riasztás',
  ADMIN_LOGIN_FAIL: 'Admin login fail', ADMIN_OTP_FAIL: 'Admin OTP fail',
}

const th: CSSProperties = {
  textAlign: 'left', color: 'var(--text2)', fontWeight: 600,
  padding: '5px 10px', fontSize: '0.67rem', letterSpacing: '.3px',
  borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
}

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function IncidentDetailPage({ params }: PageProps) {
  await requireAdminPage()

  const { id } = await params

  const incident = await prisma.auditLog.findUnique({
    where: { id },
    select: {
      id: true, action: true, entity: true, entityId: true,
      userId: true, workshopId: true, actorEmail: true,
      ip: true, userAgent: true, details: true, createdAt: true,
    },
  })

  if (!incident || incident.action !== 'SECURITY_ALERT') notFound()

  let det: Record<string, unknown> = {}
  try { det = JSON.parse(incident.details ?? '{}') as Record<string, unknown> } catch { /* noop */ }

  const sev = (det.severity as string | undefined) ?? 'UNKNOWN'
  const alertType = (det.type as string | undefined) ?? '—'
  const title = (det.title as string | undefined) ?? alertType
  const description = (det.description as string | undefined) ?? '—'
  const count = det.count as number | undefined
  const windowMinutes = det.windowMinutes as number | undefined
  const affectedUserId = (det.userId as string | undefined) ?? incident.userId
  const affectedEmail = (det.email as string | undefined) ?? incident.actorEmail
  const affectedIp = (det.ip as string | undefined) ?? incident.ip

  // Related events: same IP ±1h OR same userId ±1h
  const windowStart = new Date(incident.createdAt.getTime() - 60 * 60 * 1000)
  const windowEnd = new Date(incident.createdAt.getTime() + 60 * 60 * 1000)

  const relatedByIp = affectedIp
    ? await prisma.auditLog.findMany({
        where: {
          ip: affectedIp,
          createdAt: { gte: windowStart, lte: windowEnd },
          id: { not: id },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, action: true, actorEmail: true, ip: true, details: true, createdAt: true, userId: true },
      })
    : []

  const relatedByUser = affectedUserId
    ? await prisma.auditLog.findMany({
        where: {
          userId: affectedUserId,
          createdAt: { gte: windowStart, lte: windowEnd },
          id: { not: id },
          ip: affectedIp ? { not: affectedIp } : undefined, // avoid double-counting
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, action: true, actorEmail: true, ip: true, details: true, createdAt: true, userId: true },
      })
    : []

  // RESPONSE CHECKLIST per severity
  const CHECKLISTS: Record<string, string[]> = {
    CRITICAL: [
      'Azonosítsa az érintett IP-t / userId-t az alábbi related events táblából',
      'Tiltsa le az IP-t a Fly.io tűzfalon: fly ips remove <IP>',
      'Érintett user deaktiválása: /admin/users → Deaktiválás',
      'JWT secret rotation: fly secrets set JWT_SECRET=$(openssl rand -base64 32)',
      'Értesítse az érintett felhasználót email-ben',
      'Post-mortem: dokumentálja a root cause-t és a lépéseket',
    ],
    HIGH: [
      'Azonosítsa az érintett IP-t / userId-t',
      'Vizsgálja meg a related events összefüggéseit',
      'Fontolja meg az IP ideiglenes blokkolását',
      'Ellenőrizze, van-e sikeres bejelentkezés az érintett user-től',
      'Dokumentálja az incidenst',
    ],
    MEDIUM: [
      'Ellenőrizze az érintett user jogosultságait (/admin/users)',
      'Vizsgálja meg, milyen erőforráshoz próbált hozzáférni',
      'Ha ismétlődő minta: fontolja meg a user deaktiválást',
    ],
    LOW: [
      'Naplózza az eseményt',
      'Ha ismétlődik 24h-n belül: emelje a prioritást',
    ],
  }

  const checklist = CHECKLISTS[sev] ?? CHECKLISTS.LOW

  const parseD = (d: string | null) => {
    try { return JSON.parse(d ?? '{}') as Record<string, unknown> } catch { return {} }
  }

  return (
    <div>
      {/* Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1rem', fontSize: '0.78rem', color: 'var(--text2)' }}>
        <Link href="/admin/security" style={{ color: 'var(--text2)', textDecoration: 'none' }}>Biztonság</Link>
        <span>›</span>
        <Link href="/admin/security/incidents" style={{ color: 'var(--text2)', textDecoration: 'none' }}>Incidensek</Link>
        <span>›</span>
        <span style={{ color: 'var(--text)', fontFamily: 'monospace', fontSize: '0.72rem' }}>{id.slice(0, 8)}…</span>
      </div>

      {/* Incident header */}
      <div
        style={{
          background: 'var(--card)',
          border: `1px solid ${SEV_COLOR[sev]}40`,
          borderLeft: `4px solid ${SEV_COLOR[sev]}`,
          borderRadius: 10, padding: '1.25rem', marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 5, fontSize: '0.72rem', fontWeight: 700, background: SEV_BG[sev] ?? SEV_BG.UNKNOWN, color: SEV_COLOR[sev] ?? SEV_COLOR.UNKNOWN }}>
                {SEV_LABEL[sev] ?? sev}
              </span>
              <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text2)' }}>{alertType}</span>
            </div>
            <h1 style={{ margin: '0 0 6px', fontSize: '1.2rem', fontWeight: 800, color: 'var(--text)' }}>{title}</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text2)', lineHeight: 1.5 }}>{description}</p>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text2)', textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text)' }}>
              {new Date(incident.createdAt).toLocaleString('hu-HU')}
            </div>
            <div style={{ marginTop: 4 }}>ID: <code style={{ fontSize: '0.68rem' }}>{incident.id}</code></div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
        {/* Incidens adatok */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Incidens adatok
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
            <tbody>
              {[
                ['Detektált', new Date(incident.createdAt).toLocaleString('hu-HU')],
                ['Súlyosság', SEV_LABEL[sev] ?? sev],
                ['Típus', alertType],
                ['Forrás IP', affectedIp ?? '—'],
                ['User ID', affectedUserId ?? '—'],
                ['Email', affectedEmail ?? '—'],
                ['Esemény szám', count !== undefined ? `${count}×` : '—'],
                ['Detekciós ablak', windowMinutes !== undefined ? `${windowMinutes} perc` : '—'],
                ['Tenant (workshopId)', incident.workshopId ?? '—'],
              ].map(([label, value]) => (
                <tr key={label} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '6px 10px', color: 'var(--text2)', fontSize: '0.73rem', whiteSpace: 'nowrap', width: 140 }}>{label}</td>
                  <td style={{ padding: '6px 10px', color: 'var(--text)', fontFamily: typeof value === 'string' && (label === 'Forrás IP' || label === 'User ID' || label === 'Tenant (workshopId)') ? 'monospace' : undefined, fontSize: '0.75rem' }}>
                    {value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Incidenskezelési checklist */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Incidenskezelési checklist
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {checklist.map((item, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <div style={{ width: 20, height: 20, borderRadius: 4, border: `2px solid ${SEV_COLOR[sev]}`, flexShrink: 0, marginTop: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: '0.65rem', color: SEV_COLOR[sev], fontWeight: 800 }}>{i + 1}</span>
                </div>
                <span style={{ fontSize: '0.77rem', color: 'var(--text2)', lineHeight: 1.5 }}>{item}</span>
              </div>
            ))}
          </div>

          {sev === 'CRITICAL' && (
            <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.8rem', background: 'rgba(220,38,38,.08)', border: '1px solid rgba(220,38,38,.2)', borderRadius: 7, fontSize: '0.72rem', color: '#dc2626' }}>
              <strong>Azonnali intézkedés szükséges.</strong> CRITICAL incidenseknél minden perc számít.
            </div>
          )}
        </div>
      </div>

      {/* Raw details JSON */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
          Nyers részletek (AuditLog.details)
        </h2>
        <pre style={{ margin: 0, fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text)', background: 'var(--bg)', padding: '0.75rem', borderRadius: 7, overflowX: 'auto', lineHeight: 1.6 }}>
          {JSON.stringify(det, null, 2)}
        </pre>
      </div>

      {/* Related events by IP */}
      {relatedByIp.length > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', marginBottom: '1rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Kapcsolódó események — azonos IP: <code style={{ fontSize: '0.82rem' }}>{affectedIp}</code>
            <span style={{ fontSize: '0.72rem', color: 'var(--text2)', marginLeft: 8 }}>(±1 óra)</span>
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr>{['IDŐPONT', 'ESEMÉNY', 'USER', 'RÉSZLETEK'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {relatedByIp.map(ev => {
                  const d = parseD(ev.details)
                  return (
                    <tr key={ev.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '5px 10px', fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                        {new Date(ev.createdAt).toLocaleString('hu-HU')}
                      </td>
                      <td style={{ padding: '5px 10px', color: 'var(--text)', fontSize: '0.75rem' }}>
                        {ACTION_LABELS[ev.action] ?? ev.action}
                      </td>
                      <td style={{ padding: '5px 10px', color: 'var(--text2)', fontSize: '0.72rem', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ev.actorEmail ?? ev.userId ?? '—'}
                      </td>
                      <td style={{ padding: '5px 10px', color: 'var(--text2)', fontSize: '0.7rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {(d.description as string | undefined) ?? (d.type as string | undefined) ?? JSON.stringify(d).slice(0, 60)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Related events by user */}
      {relatedByUser.length > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', marginBottom: '1rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Kapcsolódó események — azonos felhasználó: <code style={{ fontSize: '0.82rem' }}>{affectedEmail ?? affectedUserId}</code>
            <span style={{ fontSize: '0.72rem', color: 'var(--text2)', marginLeft: 8 }}>(±1 óra, különböző IP)</span>
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr>{['IDŐPONT', 'ESEMÉNY', 'IP', 'RÉSZLETEK'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {relatedByUser.map(ev => {
                  const d = parseD(ev.details)
                  return (
                    <tr key={ev.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '5px 10px', fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                        {new Date(ev.createdAt).toLocaleString('hu-HU')}
                      </td>
                      <td style={{ padding: '5px 10px', color: 'var(--text)', fontSize: '0.75rem' }}>
                        {ACTION_LABELS[ev.action] ?? ev.action}
                      </td>
                      <td style={{ padding: '5px 10px', fontFamily: 'monospace', color: 'var(--text2)', fontSize: '0.7rem' }}>
                        {ev.ip ?? '—'}
                      </td>
                      <td style={{ padding: '5px 10px', color: 'var(--text2)', fontSize: '0.7rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {(d.description as string | undefined) ?? (d.type as string | undefined) ?? JSON.stringify(d).slice(0, 60)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {relatedByIp.length === 0 && relatedByUser.length === 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="info" size={16} style={{ color: 'var(--text2)', flexShrink: 0 }} />
            <span style={{ fontSize: '0.8rem', color: 'var(--text2)' }}>
              Nincs kapcsolódó esemény az incidens ±1 órás ablakában.
            </span>
          </div>
        </div>
      )}

      {/* Admin action links */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
          Gyors műveletek
        </h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link href="/admin/audit" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}>
            <Icon name="clipboard" size={14} /> Audit napló
          </Link>
          <Link href="/admin/users" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}>
            <Icon name="users" size={14} /> Felhasználók kezelése
          </Link>
          <Link href="/admin/security/incidents" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}>
            <Icon name="alert" size={14} /> Összes incidens
          </Link>
        </div>
      </div>
    </div>
  )
}
