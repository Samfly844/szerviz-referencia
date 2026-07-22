import { requireAdminPage } from '@/lib/requireAdmin'
import prisma from '@/lib/prisma'
import type { CSSProperties } from 'react'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Fizetési Anomáliák — Admin' }

// ─── Konstansok ───────────────────────────────────────────────────────────────

const SEV_LABEL: Record<string, string> = {
  CRITICAL: 'KRITIKUS', HIGH: 'MAGAS', MEDIUM: 'KÖZEPES', LOW: 'ALACSONY',
}
const SEV_COLOR: Record<string, string> = {
  CRITICAL: '#dc2626', HIGH: '#d97706', MEDIUM: '#2563eb', LOW: '#16a34a',
}
const SEV_BG: Record<string, string> = {
  CRITICAL: 'rgba(220,38,38,.12)', HIGH: 'rgba(217,119,6,.12)',
  MEDIUM: 'rgba(37,99,235,.12)', LOW: 'rgba(22,163,74,.12)',
}
const TYPE_LABEL: Record<string, string> = {
  AMOUNT_ANOMALY: 'Összeg-anomália',
  FREQUENCY_ANOMALY: 'Frekvencia-anomália',
  RECONCILIATION_MISMATCH: 'Egyeztetési eltérés',
  GRACE_ABUSE: 'Türelmi visszaélés',
  DEFERRED_ABUSE: 'Ismétlődő elmaradás',
}

// ─── Stílusok ─────────────────────────────────────────────────────────────────

const th: CSSProperties = {
  textAlign: 'left', color: 'var(--text2)', fontWeight: 600,
  padding: '6px 10px', fontSize: '0.67rem', letterSpacing: '.3px',
  borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap',
}
const td: CSSProperties = {
  padding: '10px', borderBottom: '1px solid var(--border)',
  fontSize: '0.8rem', color: 'var(--text1)', verticalAlign: 'middle',
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div style={{
      background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10,
      padding: '16px 20px', minWidth: 130,
    }}>
      <div style={{ fontSize: '0.7rem', color: 'var(--text2)', fontWeight: 600, marginBottom: 6, letterSpacing: '.3px', textTransform: 'uppercase' }}>
        {label}
      </div>
      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text1)', lineHeight: 1 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: '0.72rem', color: 'var(--text2)', marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

function RiskBar({ score }: { score: number }) {
  const color = score >= 80 ? '#dc2626' : score >= 60 ? '#d97706' : score >= 40 ? '#2563eb' : '#16a34a'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ width: 60, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${score}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontWeight: 700, color, fontSize: '0.8rem' }}>{score}</span>
    </div>
  )
}

// ─── Oldal ─────────────────────────────────────────────────────────────────────

export default async function FraudPage() {
  await requireAdminPage()

  const since30 = new Date(Date.now() - 30 * 86_400_000)

  // Párhuzamos lekérdezések
  const [alerts, statusCounts, severityCounts, last30Count] = await Promise.all([
    prisma.fraudAlert.findMany({
      where: { status: 'open' },
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    }),
    prisma.fraudAlert.groupBy({ by: ['status'], _count: { id: true } }),
    prisma.fraudAlert.groupBy({
      by: ['severity'], where: { status: 'open' }, _count: { id: true },
    }),
    prisma.fraudAlert.count({ where: { createdAt: { gte: since30 } } }),
  ])

  // Felhasználó adatok batch-ben (ne async map-ben)
  const userIds = [...new Set(alerts.map(a => a.userId))]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, email: true, company: true },
  })
  const userMap = new Map(users.map(u => [u.id, u]))

  // Statisztikák
  const totalAlerts = statusCounts.reduce((s, r) => s + r._count.id, 0)
  const openAlerts = statusCounts.find(r => r.status === 'open')?._count.id ?? 0
  const falsePositives = statusCounts.find(r => r.status === 'false_positive')?._count.id ?? 0
  const reviewed = statusCounts.find(r => r.status === 'reviewed')?._count.id ?? 0
  const fpRate = reviewed + falsePositives > 0
    ? Math.round((falsePositives / (reviewed + falsePositives)) * 100)
    : null
  const criticalOpen = severityCounts.find(r => r.severity === 'CRITICAL')?._count.id ?? 0
  const highOpen = severityCounts.find(r => r.severity === 'HIGH')?._count.id ?? 0

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1200, margin: '0 auto' }}>
      {/* Fejléc */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700, color: 'var(--text1)' }}>
          Fizetési Anomáliák
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text2)' }}>
          Valós idejű fraud és anomália detektálás — statisztikai alapú, finomhangolható küszöbök
        </p>
      </div>

      {/* Statisztika kártyák */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 28 }}>
        <StatCard label="Összes riasztás" value={totalAlerts} />
        <StatCard label="Nyitott" value={openAlerts} sub={`${criticalOpen} kritikus, ${highOpen} magas`} />
        <StatCard label="Utolsó 30 nap" value={last30Count} />
        <StatCard
          label="Hamis riasztás arány"
          value={fpRate != null ? `${fpRate}%` : '—'}
          sub={fpRate != null ? `${falsePositives}/${reviewed + falsePositives} felülvizsgált` : 'Nincs adat'}
        />
      </div>

      {/* Nyitott riasztások táblázata */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text1)' }}>
            Nyitott riasztások ({openAlerts})
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>
            Átvizsgáláshoz: <code style={{ fontSize: '0.72rem', background: 'var(--border)', padding: '2px 6px', borderRadius: 4 }}>PATCH /api/admin/fraud/[id]</code>
          </span>
        </div>

        {alerts.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text2)', fontSize: '0.85rem' }}>
            ✓ Nincsenek nyitott fizetési anomáliák
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>SÚLYOSSÁG</th>
                  <th style={th}>KOCKÁZAT</th>
                  <th style={th}>TÍPUS</th>
                  <th style={th}>CÍM</th>
                  <th style={th}>FELHASZNÁLÓ</th>
                  <th style={th}>ENTITÁS</th>
                  <th style={th}>DÁTUM</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map(alert => {
                  const user = userMap.get(alert.userId)
                  const sev = alert.severity
                  return (
                    <tr key={alert.id} style={{ transition: 'background .1s' }}>
                      <td style={td}>
                        <span style={{
                          display: 'inline-block', padding: '2px 8px', borderRadius: 4,
                          fontSize: '0.68rem', fontWeight: 700,
                          background: SEV_BG[sev] ?? 'transparent',
                          color: SEV_COLOR[sev] ?? 'inherit',
                        }}>
                          {SEV_LABEL[sev] ?? sev}
                        </span>
                      </td>
                      <td style={td}>
                        <RiskBar score={alert.riskScore} />
                      </td>
                      <td style={{ ...td, color: 'var(--text2)', fontSize: '0.75rem' }}>
                        {TYPE_LABEL[alert.alertType] ?? alert.alertType}
                      </td>
                      <td style={{ ...td, maxWidth: 220 }}>
                        <span style={{ fontWeight: 600 }}>{alert.title}</span>
                      </td>
                      <td style={td}>
                        <div style={{ fontSize: '0.78rem' }}>{user?.email ?? alert.userId.slice(0, 12) + '…'}</div>
                        {user?.company && <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>{user.company}</div>}
                      </td>
                      <td style={{ ...td, fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--text2)' }}>
                        <div>{alert.entityType}</div>
                        {alert.entityId && <div style={{ fontSize: '0.65rem' }}>{alert.entityId.slice(0, 14)}…</div>}
                      </td>
                      <td style={{ ...td, color: 'var(--text2)', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>
                        {alert.createdAt.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' })}
                        {' '}
                        {alert.createdAt.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Küszöbértékek doku */}
      <details style={{ marginTop: 28 }}>
        <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'var(--text2)', fontWeight: 600, padding: '8px 0' }}>
          Detektor küszöbértékek és finomhangolás
        </summary>
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 12 }}>
          {[
            { nev: 'Összeg-anomália (z-score)', leiras: 'Min. 3 minta után aktív. |z| > 2.5 → KÖZEPES (65p), |z| > 3 → MAGAS (80p), |z| > 4 → KRITIKUS (95p).', hangol: 'Csökkentsd a z-score küszöböt 2.0-ra ha több riasztást szeretnél; emeld 3.0-ra kevesebb hamis találathoz.' },
            { nev: 'Frekvencia-anomália', leiras: '0 tranzakció az utolsó 30 napban, de a havi átlag ≥ 1 → MAGAS (65p). Hirtelen megugrás (3x avg) → KÖZEPES (50p).', hangol: 'Az avg < 0.5 kizárja az alkalmi vásárlókat. Növeld 1.0-ra csak a rendszeres ügyfelekhez.' },
            { nev: 'Banki egyeztetési eltérés', leiras: 'Érvénytelen hivatkozási kód → MAGAS (75p). Összeg-eltérés: >10% → KÖZEPES (45p), >20% → MAGAS (65p), >50% → KRITIKUS (85p).', hangol: 'Az 5000 HUF abszolút küszöb (30p) kerekítési hibák szűrésére. Emeld 10 000-re ha sok a hamis találat.' },
            { nev: 'Türelmi idő visszaélés', leiras: '1 eset → ALACSONY (25p), 2 → KÖZEPES (55p), 3 → MAGAS (75p), 4+ → KRITIKUS (90p).', hangol: 'Ha a szervizek természetesen 2-3 alkalommal grace period-ba kerülnek, emeld a KÖZEPES küszöböt 3-ra.' },
            { nev: 'Ismétlődő PAST_DUE', leiras: '1 elmaradás → ALACSONY (15p), 2 → KÖZEPES (35p), 3 → MAGAS (60p), 4+ → KRITIKUS (80p).', hangol: 'Konzervatívabb: emeld az indítók számát (2→3 KÖZEPES stb.) ha sok a rövid próba-és-lejárat ciklus.' },
          ].map(item => (
            <div key={item.nev} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, padding: '14px 16px' }}>
              <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--text1)', marginBottom: 6 }}>{item.nev}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text2)', marginBottom: 8, lineHeight: 1.5 }}>{item.leiras}</div>
              <div style={{ fontSize: '0.72rem', color: '#2563eb', lineHeight: 1.5 }}><strong>Hangolás:</strong> {item.hangol}</div>
            </div>
          ))}
        </div>
      </details>
    </div>
  )
}
