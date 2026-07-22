import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getSession } from '@/lib/session'
import { resolveRange, getLocationDetail } from '@/lib/orgReports'
import { roleLabel } from '@/lib/rbac'
import DateRangeControl from '../../_components/DateRangeControl'

export const dynamic = 'force-dynamic'

function fmtHuf(n: number): string {
  return n.toLocaleString('hu-HU') + ' Ft'
}

const ACTIVITY_LABEL: Record<string, string> = { felvetel: 'Felvétel', appointment: 'Időpont', szamla: 'Számla' }

function TrendBadge({ pct }: { pct: number | null }) {
  if (pct === null) return null
  const up = pct >= 0
  return (
    <span style={{ marginLeft: 6, fontSize: '0.7rem', fontWeight: 700, color: up ? '#16a34a' : '#dc2626' }}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%
    </span>
  )
}

export default async function LocationDetailPage({
  params, searchParams,
}: {
  params: Promise<{ locationId: string }>
  searchParams: Promise<{ range?: string; from?: string; to?: string }>
}) {
  const session = await getSession()
  if (!session) return null

  const { locationId } = await params
  const range = resolveRange(await searchParams)
  const detail = await getLocationDetail(session.userId, locationId, range)
  if (!detail) return notFound()

  const { location, kpis, trend, conversion, staff, recent } = detail
  const title = location.company || location.name || location.email

  const card: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }
  const cards = [
    { label: 'Felvételek', value: kpis.felv.toLocaleString('hu-HU'), trend: trend?.felv ?? null },
    { label: 'Időpontok', value: kpis.appt.toLocaleString('hu-HU'), trend: trend?.appt ?? null },
    { label: 'Árbevétel', value: fmtHuf(kpis.revenue), trend: trend?.revenue ?? null },
    { label: 'Munkatársak', value: kpis.staff.toLocaleString('hu-HU'), trend: null as number | null },
  ]

  const statusOrder = ['uj', 'elemzett', 'kikulve', 'elfogadva', 'elutasitva', 'szamlazott']

  return (
    <div>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/dashboard/szervezet/riportok" style={{ fontSize: '0.8rem', color: 'var(--text2)', textDecoration: 'none' }}>← Vissza a riportokhoz</Link>
        <h2 style={{ margin: '6px 0 0', fontSize: '1.1rem', fontWeight: 800, color: 'var(--text)' }}>{title}</h2>
      </div>

      <DateRangeControl />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {cards.map(c => (
          <div key={c.label} style={card}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text2)', fontWeight: 600, marginBottom: 6 }}>{c.label}</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text)', lineHeight: 1 }}>
              {c.value}<TrendBadge pct={c.trend} />
            </div>
          </div>
        ))}
      </div>

      {/* Konverzió / státusz bontás */}
      <div style={{ ...card, marginBottom: '1.5rem' }}>
        <h3 style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>Konverzió és státuszok</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', marginBottom: '1rem' }}>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>Elfogadási arány</div><div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>{conversion.elfogadasiArany}%</div></div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>Kiküldési arány</div><div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>{conversion.kikuldesArany}%</div></div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>Ajánlat → számla</div><div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>{conversion.ajanlatSzamlaArany}%</div></div>
          <div><div style={{ fontSize: '0.7rem', color: 'var(--text2)' }}>Számlák</div><div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>{conversion.szamlaCount}</div></div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {statusOrder.map(s => (
            <span key={s} style={{ padding: '3px 9px', borderRadius: 5, background: 'var(--surface2)', fontSize: '0.74rem', color: 'var(--text2)' }}>
              {s}: <strong style={{ color: 'var(--text)' }}>{conversion.felvByStatus[s] ?? 0}</strong>
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: '1rem' }}>
        {/* Munkatársak */}
        <div style={card}>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>Munkatársak ({staff.length})</h3>
          {staff.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--text2)', margin: 0 }}>Nincs munkatárs ezen a telephelyen.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {staff.map((s, i) => (
                <div key={`${s.name ?? 'x'}-${s.role}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                  <span style={{ color: 'var(--text)' }}>{s.name || '(névtelen)'}</span>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ color: 'var(--text2)', fontSize: '0.74rem' }}>{roleLabel(s.role)}</span>
                    {s.deactivatedAt && <span style={{ color: '#dc2626', fontSize: '0.66rem', fontWeight: 700 }}>INAKTÍV</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Legutóbbi aktivitás */}
        <div style={card}>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>Legutóbbi aktivitás</h3>
          {recent.length === 0 ? (
            <p style={{ fontSize: '0.8rem', color: 'var(--text2)', margin: 0 }}>Nincs esemény az időszakban.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recent.map((a, i) => (
                <div key={`${a.type}-${a.at.toISOString()}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ color: 'var(--text2)', fontSize: '0.7rem', marginRight: 6 }}>{ACTIVITY_LABEL[a.type]}</span>
                    {a.label}
                  </span>
                  <span style={{ color: 'var(--text2)', fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                    {a.statusz} · {a.at.toLocaleDateString('hu-HU')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
