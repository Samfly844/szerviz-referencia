import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import Link from 'next/link'
import type { CSSProperties } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Biztonság — Admin' }

// ─── Helpers ─────────────────────────────────────────────────────────────────

function since(minutes: number): Date {
  return new Date(Date.now() - minutes * 60 * 1000)
}

function parseSev(details: string | null): string {
  if (!details) return 'UNKNOWN'
  try { return (JSON.parse(details) as { severity?: string }).severity ?? 'UNKNOWN' } catch { return 'UNKNOWN' }
}

function parseDet(details: string | null): Record<string, unknown> | null {
  if (!details) return null
  try { return JSON.parse(details) as Record<string, unknown> } catch { return null }
}

function fillHourlySlots(rows: Array<{ hour: Date; count: bigint }>, n = 24): number[] {
  const map = new Map<number, number>()
  for (const r of rows) {
    const h = new Date(r.hour)
    h.setMinutes(0, 0, 0)
    map.set(h.getTime(), Number(r.count))
  }
  const slots: number[] = []
  const base = new Date()
  base.setMinutes(0, 0, 0)
  for (let i = n - 1; i >= 0; i--) {
    slots.push(map.get(base.getTime() - i * 3_600_000) ?? 0)
  }
  return slots
}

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
  JWT_VIOLATION: 'JWT szabálysértés',
  TENANT_ISOLATION_VIOLATION: 'Tenant-izolációs sértés',
  RATE_LIMIT_BREACH: 'Rate limit breach',
  SECURITY_ALERT: 'Biztonsági riasztás',
  ADMIN_LOGIN_FAIL: 'Admin bejelentkezés (fail)',
  ADMIN_OTP_FAIL: 'Admin OTP (fail)',
  LOGIN_FAIL: 'Bejelentkezés (fail)',
  PERMISSION_DENY: 'Hozzáférés megtagadva',
}

const th: CSSProperties = {
  textAlign: 'left', color: 'var(--text2)', fontWeight: 600,
  padding: '5px 8px', fontSize: '0.67rem', letterSpacing: '.3px',
  borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
}

// ─── UI Helper components (server-only, no hooks) ─────────────────────────────

function Sparkline({ slots, color }: { slots: number[]; color: string }) {
  const max = Math.max(...slots, 1)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 1.5, height: 42 }}>
      {slots.map((v, i) => (
        <div
          key={i}
          title={String(v)}
          style={{
            flex: 1,
            background: v > 0 ? color : 'var(--border)',
            borderRadius: '1px 1px 0 0',
            height: `${v > 0 ? Math.max(6, Math.round((v / max) * 100)) : 3}%`,
            opacity: v > 0 ? 0.85 : 0.25,
          }}
        />
      ))}
    </div>
  )
}

function BruteGauge({ value }: { value: number }) {
  const color = value >= 30 ? '#dc2626' : value >= 15 ? '#d97706' : '#22c55e'
  const label = value >= 30 ? 'KRITIKUS' : value >= 15 ? 'FIGYELMEZTETÉS' : 'NORMÁLIS'
  const pct = Math.min(Math.round((value / 50) * 100), 100)
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '2.2rem', fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: '0.65rem', color: 'var(--text2)', margin: '4px 0' }}>login fail / 1h</div>
      <div style={{ height: 8, background: 'var(--border)', borderRadius: 4, overflow: 'hidden', margin: '4px 0' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 4 }} />
      </div>
      <span style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 4, fontSize: '0.62rem', fontWeight: 700, background: `${color}1a`, color }}>
        {label}
      </span>
    </div>
  )
}

function SectionHead({ title, color }: { title: string; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 0.65rem' }}>
      <div style={{ width: 3, height: 18, background: color, borderRadius: 2, flexShrink: 0 }} />
      <h2 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--text)' }}>{title}</h2>
    </div>
  )
}

function XAxis() {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.58rem', color: 'var(--text2)', marginTop: 3 }}>
      <span>−24h</span><span>−18h</span><span>−12h</span><span>−6h</span><span>most</span>
    </div>
  )
}

function StatChip({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div style={{ fontSize: '0.62rem', color: 'var(--text2)' }}>{label}</div>
      <div style={{ fontSize: '1.15rem', fontWeight: 800, color, lineHeight: 1.1 }}>{value}</div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function AdminSecurityPage() {
  await requireAdminPage()

  const w7d = since(7 * 24 * 60)
  const w24h = since(24 * 60)
  const w1h = since(60)

  const SEC_ACTIONS = [
    'JWT_VIOLATION', 'TENANT_ISOLATION_VIOLATION', 'RATE_LIMIT_BREACH',
    'SECURITY_ALERT', 'ADMIN_LOGIN_FAIL', 'ADMIN_OTP_FAIL', 'LOGIN_FAIL', 'PERMISSION_DENY',
  ]

  const [
    alertHistory, recentEvents,
    loginFails24h, loginFails1h,
    permDenials24h, jwtViolations24h,
    tenantViolations7d, adminAuthFails7d, securityAlerts7d,
    topIps,
    jwtHR, loginHR, rlHR,
    permByUser,
    tenantList,
  ] = await Promise.all([
    prisma.auditLog.findMany({
      where: { action: 'SECURITY_ALERT', createdAt: { gte: w7d } },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, details: true, createdAt: true, ip: true },
    }),
    prisma.auditLog.findMany({
      where: { action: { in: SEC_ACTIONS }, createdAt: { gte: w24h } },
      orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, action: true, actorEmail: true, ip: true, details: true, createdAt: true, userId: true },
    }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAIL', createdAt: { gte: w1h } } }),
    prisma.auditLog.count({ where: { action: 'PERMISSION_DENY', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'JWT_VIOLATION', createdAt: { gte: w24h } } }),
    prisma.auditLog.count({ where: { action: 'TENANT_ISOLATION_VIOLATION', createdAt: { gte: w7d } } }),
    prisma.auditLog.count({ where: { action: { in: ['ADMIN_LOGIN_FAIL', 'ADMIN_OTP_FAIL'] }, createdAt: { gte: w7d } } }),
    prisma.auditLog.count({ where: { action: 'SECURITY_ALERT', createdAt: { gte: w7d } } }),
    prisma.auditLog.groupBy({
      by: ['ip'],
      where: {
        action: { in: ['LOGIN_FAIL', 'ADMIN_LOGIN_FAIL', 'RATE_LIMIT_BREACH', 'JWT_VIOLATION'] },
        createdAt: { gte: w24h },
        ip: { not: null },
      },
      _count: { id: true }, orderBy: { _count: { id: 'desc' } }, take: 10,
    }),
    // Hourly trend queries (PostgreSQL date_trunc)
    prisma.$queryRaw<Array<{ hour: Date; count: bigint }>>`
      SELECT date_trunc('hour', "createdAt") AS hour, COUNT(*)::bigint AS count
      FROM "AuditLog"
      WHERE action = 'JWT_VIOLATION' AND "createdAt" > NOW() - INTERVAL '24 hours'
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<Array<{ hour: Date; count: bigint }>>`
      SELECT date_trunc('hour', "createdAt") AS hour, COUNT(*)::bigint AS count
      FROM "AuditLog"
      WHERE action = 'LOGIN_FAIL' AND "createdAt" > NOW() - INTERVAL '24 hours'
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<Array<{ hour: Date; count: bigint }>>`
      SELECT date_trunc('hour', "createdAt") AS hour, COUNT(*)::bigint AS count
      FROM "AuditLog"
      WHERE action = 'RATE_LIMIT_BREACH' AND "createdAt" > NOW() - INTERVAL '24 hours'
      GROUP BY 1 ORDER BY 1`,
    prisma.auditLog.groupBy({
      by: ['actorEmail', 'userId'],
      where: { action: 'PERMISSION_DENY', createdAt: { gte: w24h } },
      _count: { id: true }, orderBy: { _count: { id: 'desc' } }, take: 10,
    }),
    prisma.auditLog.findMany({
      where: { action: 'TENANT_ISOLATION_VIOLATION', createdAt: { gte: w7d } },
      orderBy: { createdAt: 'desc' }, take: 20,
      select: { id: true, userId: true, actorEmail: true, ip: true, details: true, createdAt: true },
    }),
  ])

  const jwtSlots = fillHourlySlots(jwtHR)
  const loginSlots = fillHourlySlots(loginHR)
  const rlSlots = fillHourlySlots(rlHR)

  const bySev = alertHistory.reduce<Record<string, number>>((acc, x) => {
    const s = parseSev(x.details); acc[s] = (acc[s] ?? 0) + 1; return acc
  }, {})

  const critN = bySev['CRITICAL'] ?? 0
  const highN = bySev['HIGH'] ?? 0

  const kpis = [
    {
      label: 'Tenant sértés (7 nap)', value: tenantViolations7d,
      sub: tenantViolations7d > 0 ? 'Azonnali vizsgálat!' : 'Nincs sértés',
      color: tenantViolations7d > 0 ? '#dc2626' : '#22c55e',
      icon: 'shield' as const,
      border: tenantViolations7d > 0 ? 'rgba(220,38,38,.35)' : 'var(--border)',
    },
    {
      label: 'JWT szabálysértés (24h)', value: jwtViolations24h,
      sub: jwtViolations24h >= 5 ? 'Kritikus!' : jwtViolations24h > 0 ? 'Gyanús' : 'Normális',
      color: jwtViolations24h >= 5 ? '#dc2626' : jwtViolations24h > 0 ? '#d97706' : '#22c55e',
      icon: 'lock' as const, border: 'var(--border)',
    },
    {
      label: 'Login hibák (24h)', value: loginFails24h,
      sub: `1h: ${loginFails1h}`,
      color: loginFails24h > 50 ? '#dc2626' : loginFails24h > 20 ? '#d97706' : '#22c55e',
      icon: 'lock' as const, border: 'var(--border)',
    },
    {
      label: 'Perm. megtagadva (24h)', value: permDenials24h,
      sub: permDenials24h > 10 ? 'Magas!' : 'Normális',
      color: permDenials24h > 10 ? '#d97706' : '#22c55e',
      icon: 'x-circle' as const, border: 'var(--border)',
    },
    {
      label: 'Admin auth hibák (7 nap)', value: adminAuthFails7d,
      sub: adminAuthFails7d > 5 ? 'Brute force!' : 'Normális',
      color: adminAuthFails7d > 5 ? '#dc2626' : '#22c55e',
      icon: 'user-x' as const, border: 'var(--border)',
    },
    {
      label: 'Riasztás (7 nap)', value: securityAlerts7d,
      sub: `${critN} kritikus · ${highN} magas`,
      color: critN > 0 ? '#dc2626' : securityAlerts7d > 0 ? '#d97706' : '#22c55e',
      icon: 'alert' as const, border: 'var(--border)',
    },
  ]

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.5rem', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: 'var(--text)' }}>
            Biztonsági irányítópult
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text2)' }}>
            5 panel · valós idejű anomáliadetekció · incidenskövetés · Prometheus + Grafana kész
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link
            href="/admin/security/incidents"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'var(--card)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}
          >
            <Icon name="alert" size={14} /> Incidensek listája
          </Link>
          <Link
            href="/admin/audit"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'var(--card)', border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text)', textDecoration: 'none' }}
          >
            <Icon name="clipboard" size={14} /> Audit napló
          </Link>
          <Link
            href="/admin/audit/security"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.85rem', borderRadius: 7, background: 'rgba(34,197,94,.08)', border: '1px solid rgba(34,197,94,.3)', fontSize: '0.78rem', fontWeight: 600, color: '#22c55e', textDecoration: 'none' }}
          >
            <Icon name="download" size={14} /> Jogi audit export
          </Link>
        </div>
      </div>

      {/* ─── Panel 5: KPI Összefoglaló ─────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(165px,1fr))', gap: '0.75rem', marginBottom: '1.75rem' }}>
        {kpis.map(k => (
          <div key={k.label} style={{ background: 'var(--card)', border: `1px solid ${k.border}`, borderRadius: 10, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--text2)', fontSize: '0.72rem', fontWeight: 600, marginBottom: 8 }}>
              <Icon name={k.icon} size={13} />{k.label}
            </div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: k.color, lineHeight: 1 }}>{k.value}</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text2)', marginTop: 5 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* ─── Panel 1: JWT Token Biztonság ──────────────────────────────────────── */}
      <SectionHead title="Panel 1 — JWT Token Biztonság" color="#dc2626" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.75rem' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            JWT szabálysértések — 24h óránkénti trend
          </div>
          <Sparkline slots={jwtSlots} color="#dc2626" />
          <XAxis />
          <div style={{ display: 'flex', gap: 20, marginTop: 12 }}>
            <StatChip label="Összesen (24h)" value={jwtViolations24h} color={jwtViolations24h > 0 ? '#dc2626' : '#22c55e'} />
            <StatChip label="Max/óra" value={Math.max(...jwtSlots)} color="var(--text)" />
            <StatChip label="Érintett órák" value={jwtSlots.filter(v => v > 0).length} color="var(--text)" />
          </div>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            Top forrás IP-k JWT + login + rate-limit szerint (24h)
          </div>
          {topIps.length === 0
            ? <p style={{ margin: 0, fontSize: '0.78rem', color: '#22c55e' }}>Nincs gyanús IP az elmúlt 24 órában.</p>
            : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                <thead>
                  <tr>{['IP', 'ESEMÉNY', 'KOCKÁZAT'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {topIps.slice(0, 8).map((row, i) => {
                    const risk = row._count.id >= 10
                      ? { l: 'KRITIKUS', c: '#dc2626' }
                      : row._count.id >= 5
                        ? { l: 'MAGAS', c: '#d97706' }
                        : { l: 'ALACSONY', c: '#22c55e' }
                    return (
                      <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                        <td style={{ padding: '5px 8px', fontFamily: 'monospace', fontSize: '0.71rem', color: 'var(--text)' }}>{row.ip}</td>
                        <td style={{ padding: '5px 8px', fontWeight: 700, textAlign: 'right', color: row._count.id > 5 ? '#dc2626' : 'var(--text)' }}>
                          {row._count.id}
                        </td>
                        <td style={{ padding: '5px 8px', textAlign: 'right' }}>
                          <span style={{ padding: '1px 6px', borderRadius: 3, fontSize: '0.6rem', fontWeight: 700, background: `${risk.c}18`, color: risk.c }}>
                            {risk.l}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )
          }
        </div>
      </div>

      {/* ─── Panel 2: RBAC/ABAC Jogosultság-anomáliák ──────────────────────────── */}
      <SectionHead title="Panel 2 — RBAC/ABAC Jogosultság-anomáliák" color="#d97706" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.75rem' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            Bejelentkezési hibák — 24h óránkénti trend
          </div>
          <Sparkline slots={loginSlots} color="#d97706" />
          <XAxis />
          <div style={{ display: 'flex', gap: 20, marginTop: 12 }}>
            <StatChip label="Login fail (24h)" value={loginFails24h} color={loginFails24h > 20 ? '#d97706' : '#22c55e'} />
            <StatChip label="Max/óra" value={Math.max(...loginSlots)} color="var(--text)" />
            <StatChip label="Perm. deny (24h)" value={permDenials24h} color={permDenials24h > 10 ? '#d97706' : '#22c55e'} />
          </div>
        </div>
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            Top felhasználók PERMISSION_DENY szerint (24h)
          </div>
          {permByUser.length === 0
            ? <p style={{ margin: 0, fontSize: '0.78rem', color: '#22c55e' }}>Nincs jogosultság-megtagadás az elmúlt 24 órában.</p>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {permByUser.slice(0, 8).map((row, i) => {
                  const lbl = row.actorEmail ?? `user:${row.userId ?? '?'}`
                  const maxC = permByUser[0]._count.id
                  const pct = Math.round((row._count.id / maxC) * 100)
                  const c = row._count.id >= 10 ? '#dc2626' : row._count.id >= 5 ? '#d97706' : '#2563eb'
                  return (
                    <div key={i}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.71rem', marginBottom: 3 }}>
                        <span style={{ color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>
                          {lbl}
                        </span>
                        <span style={{ color: c, fontWeight: 700 }}>{row._count.id}</span>
                      </div>
                      <div style={{ height: 5, background: 'var(--border)', borderRadius: 3 }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: c, borderRadius: 3 }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          }
        </div>
      </div>

      {/* ─── Panel 3: Tenant Izoláció Integritás ───────────────────────────────── */}
      <SectionHead title="Panel 3 — Tenant Izoláció Integritás" color={tenantViolations7d > 0 ? '#dc2626' : '#22c55e'} />
      <div
        style={{
          background: 'var(--card)',
          border: `1px solid ${tenantViolations7d > 0 ? 'rgba(220,38,38,.3)' : 'var(--border)'}`,
          borderRadius: 10, padding: '1rem', marginBottom: '1.75rem',
        }}
      >
        {tenantViolations7d === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon name="check-circle" size={18} style={{ color: '#22c55e', flexShrink: 0 }} />
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#22c55e', fontWeight: 600 }}>
              Tenant izoláció sértetlen — nincs cross-tenant hozzáférési kísérlet az elmúlt 7 napban.
            </p>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.75rem', padding: '0.6rem 0.85rem', background: 'rgba(220,38,38,.08)', border: '1px solid rgba(220,38,38,.25)', borderRadius: 7 }}>
              <Icon name="alert" size={16} style={{ color: '#dc2626', flexShrink: 0 }} />
              <strong style={{ color: '#dc2626', fontSize: '0.85rem' }}>
                KRITIKUS: {tenantViolations7d} tenant izolációs sértés az elmúlt 7 napban — azonnali vizsgálat szükséges!
              </strong>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                <thead>
                  <tr>{['IDŐPONT', 'TÁMADÓ USER', 'IP', 'CÉL TENANT', 'RÉSZLETEK'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {tenantList.map(ev => {
                    const d = parseDet(ev.details)
                    return (
                      <tr key={ev.id} style={{ borderTop: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontSize: '0.7rem', whiteSpace: 'nowrap', color: 'var(--text2)' }}>
                          {new Date(ev.createdAt).toLocaleString('hu-HU')}
                        </td>
                        <td style={{ padding: '6px 8px', fontSize: '0.72rem', color: 'var(--text)' }}>
                          {ev.actorEmail ?? ev.userId ?? '—'}
                        </td>
                        <td style={{ padding: '6px 8px', fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text2)' }}>
                          {ev.ip ?? '—'}
                        </td>
                        <td style={{ padding: '6px 8px', fontSize: '0.72rem', color: '#dc2626', fontWeight: 600 }}>
                          {(d?.targetWorkshopId as string | undefined) ?? '—'}
                        </td>
                        <td style={{ padding: '6px 8px', fontSize: '0.7rem', color: 'var(--text2)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {d ? JSON.stringify(d).slice(0, 90) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* ─── Panel 4: Rate Limiting & Brute Force ──────────────────────────────── */}
      <SectionHead title="Panel 4 — Rate Limiting és Brute Force" color="#2563eb" />
      <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr 1fr', gap: '1rem', marginBottom: '1.75rem' }}>
        {/* Gauge */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)' }}>Brute force intenzitás</div>
          <BruteGauge value={loginFails1h} />
          <div style={{ fontSize: '0.6rem', color: 'var(--text2)', textAlign: 'center', lineHeight: 1.6 }}>
            <span style={{ color: '#22c55e' }}>●</span> &lt;15 normál{' '}
            <span style={{ color: '#d97706' }}>●</span> &lt;30 warn{' '}
            <span style={{ color: '#dc2626' }}>●</span> ≥30 kritikus
          </div>
        </div>

        {/* Rate limit sparkline */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            Rate limit breach-ek — 24h óránkénti trend
          </div>
          <Sparkline slots={rlSlots} color="#2563eb" />
          <XAxis />
          <div style={{ display: 'flex', gap: 20, marginTop: 12 }}>
            <StatChip label="Összesen (24h)" value={rlSlots.reduce((a, b) => a + b, 0)} color="var(--text)" />
            <StatChip label="Max/óra" value={Math.max(...rlSlots)} color={Math.max(...rlSlots) > 20 ? '#d97706' : 'var(--text)'} />
          </div>
        </div>

        {/* Top IPs bar chart */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 8 }}>
            Top IP-k összesített esemény szerint (24h)
          </div>
          {topIps.length === 0
            ? <p style={{ margin: 0, fontSize: '0.78rem', color: '#22c55e' }}>Nincs gyanús IP.</p>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {topIps.slice(0, 7).map((row, i) => {
                  const maxC = topIps[0]._count.id
                  const pct = Math.round((row._count.id / maxC) * 100)
                  const c = row._count.id >= 20 ? '#dc2626' : row._count.id >= 10 ? '#d97706' : '#2563eb'
                  return (
                    <div key={i}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: 2 }}>
                        <span style={{ fontFamily: 'monospace', color: 'var(--text)' }}>{row.ip}</span>
                        <span style={{ color: c, fontWeight: 700 }}>{row._count.id}</span>
                      </div>
                      <div style={{ height: 4, background: 'var(--border)', borderRadius: 2 }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: c, borderRadius: 2 }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          }
        </div>
      </div>

      {/* ─── Riasztások súlyosság + Legutóbbi események ──────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: '1rem', marginBottom: '1.75rem' }}>
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
            Riasztások súlyosság szerint (7 nap)
          </h2>
          {Object.keys(bySev).length === 0
            ? <p style={{ margin: 0, fontSize: '0.8rem', color: '#22c55e' }}>Nincs riasztás az elmúlt 7 napban.</p>
            : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map(sev => {
                  const count = bySev[sev] ?? 0
                  const pct = securityAlerts7d > 0 ? Math.round((count / securityAlerts7d) * 100) : 0
                  return (
                    <div key={sev}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: 4 }}>
                        <span style={{ color: SEV_COLOR[sev], fontWeight: 600 }}>{SEV_LABEL[sev]}</span>
                        <span style={{ color: 'var(--text2)' }}>{count} ({pct}%)</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--border)', borderRadius: 3 }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: SEV_COLOR[sev], borderRadius: 3 }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          }
        </div>

        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
              Legutóbbi biztonsági események (24h)
            </h2>
            <Link href="/admin/security/incidents" style={{ fontSize: '0.72rem', color: '#3b82f6', textDecoration: 'none' }}>
              Összes →
            </Link>
          </div>
          {recentEvents.length === 0
            ? <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text2)' }}>Nincs esemény.</p>
            : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                  <thead>
                    <tr>{['IDŐPONT', 'ESEMÉNY', 'IP', 'USER / EMAIL'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {recentEvents.slice(0, 12).map(ev => {
                      const d = parseDet(ev.details)
                      const sev = ev.action === 'SECURITY_ALERT' ? (d?.severity as string | undefined) : undefined
                      return (
                        <tr key={ev.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '5px 8px', color: 'var(--text2)', whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: '0.68rem' }}>
                            {new Date(ev.createdAt).toLocaleString('hu-HU')}
                          </td>
                          <td style={{ padding: '5px 8px', whiteSpace: 'nowrap' }}>
                            {sev ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <span style={{ padding: '1px 5px', borderRadius: 3, fontSize: '0.6rem', fontWeight: 700, background: SEV_BG[sev] ?? SEV_BG.UNKNOWN, color: SEV_COLOR[sev] ?? SEV_COLOR.UNKNOWN }}>
                                  {SEV_LABEL[sev] ?? sev}
                                </span>
                                <span style={{ color: 'var(--text)', fontSize: '0.71rem' }}>
                                  {d?.title as string ?? ACTION_LABELS[ev.action] ?? ev.action}
                                </span>
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text)', fontSize: '0.71rem' }}>
                                {ACTION_LABELS[ev.action] ?? ev.action}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '5px 8px', fontFamily: 'monospace', color: 'var(--text2)', fontSize: '0.68rem' }}>
                            {ev.ip ?? '—'}
                          </td>
                          <td style={{ padding: '5px 8px', color: 'var(--text2)', fontSize: '0.68rem', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {ev.actorEmail ?? ev.userId ?? '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          }
        </div>
      </div>

      {/* ─── Incidenskezelési Workflow ──────────────────────────────────────────── */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>
          Incidenskezelési Workflow (6 lépés)
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(185px,1fr))', gap: '0.75rem' }}>
          {[
            { step: '1. Detektálás', desc: 'Security monitor cron (15 perc), SECURITY_ALERT audit log bejegyzés, email riasztás CRITICAL/HIGH esetén', color: '#dc2626' },
            { step: '2. Értékelés', desc: 'Ezen az oldalon + /admin/audit naplóban az érintett IP/user azonosítása, súlyosság meghatározása', color: '#d97706' },
            { step: '3. Elszigetelés', desc: 'CRITICAL esetén: Fly.io IP tűzfal, user deaktiválás (/admin/users), session invalidálás', color: '#2563eb' },
            { step: '4. Vizsgálat', desc: 'Audit log részletek, affected userId-k, időbeli korreláció, érintett tenant-ok azonosítása', color: '#7c3aed' },
            { step: '5. Helyreállítás', desc: 'Érintett fiókok jelszó-reset, adatok integritás-ellenőrzése, tűzfal-szabályok frissítése', color: 'var(--accent)' },
            { step: '6. Post-mortem', desc: 'Root cause dokumentálás, threshold finomhangolás, playbook frissítés', color: '#059669' },
          ].map(item => (
            <div key={item.step} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.75rem', borderLeft: `3px solid ${item.color}` }}>
              <div style={{ fontWeight: 700, fontSize: '0.78rem', color: item.color, marginBottom: 4 }}>{item.step}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text2)', lineHeight: 1.5 }}>{item.desc}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.85rem', background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 7, fontSize: '0.72rem', color: 'var(--text2)' }}>
          <strong style={{ color: 'var(--text)' }}>Szükséges env vars:</strong>{' '}
          <code>SECURITY_ALERT_EMAIL</code> · <code>SIEM_WEBHOOK_URL</code> · <code>SIEM_WEBHOOK_TOKEN</code> · <code>METRICS_SECRET</code>
          {' '}— Grafana scrape: <code>GET /api/metrics</code> Bearer auth
        </div>
      </div>
    </div>
  )
}
