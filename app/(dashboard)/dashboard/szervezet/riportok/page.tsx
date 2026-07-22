import Link from 'next/link'
import { getSession } from '@/lib/session'
import { resolveRange, getOrgSummary } from '@/lib/orgReports'
import DateRangeControl from '../_components/DateRangeControl'

export const dynamic = 'force-dynamic'

function fmtHuf(n: number): string {
  return n.toLocaleString('hu-HU') + ' Ft'
}

function TrendBadge({ pct }: { pct: number | null }) {
  if (pct === null) return null
  const up = pct >= 0
  return (
    <span style={{ marginLeft: 6, fontSize: '0.7rem', fontWeight: 700, color: up ? '#16a34a' : '#dc2626' }}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%
    </span>
  )
}

export default async function RiportokPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const session = await getSession()
  if (!session) return null

  const range = resolveRange(await searchParams)
  const { rows, totals, trend } = await getOrgSummary(session.userId, range)
  const locCount = rows.filter(r => !r.isHead).length

  const qs = new URLSearchParams()
  if (range.key === 'custom' && range.from) {
    qs.set('range', 'custom')
    qs.set('from', range.from.toISOString().slice(0, 10))
    qs.set('to', new Date(range.to.getTime() - 1).toISOString().slice(0, 10))
  } else {
    qs.set('range', range.key)
  }
  const linkQs = qs.toString()

  const cards: { label: string; value: string; sub: string; trend?: number | null }[] = [
    { label: 'Telephelyek', value: String(rows.length), sub: `${locCount} csatolt + saját` },
    { label: 'Felvételek', value: totals.felv.toLocaleString('hu-HU'), sub: 'az időszakban', trend: trend?.felv ?? null },
    { label: 'Időpontok', value: totals.appt.toLocaleString('hu-HU'), sub: 'az időszakban', trend: trend?.appt ?? null },
    { label: 'Munkatársak', value: totals.staff.toLocaleString('hu-HU'), sub: 'szervezeti szinten' },
    { label: 'Árbevétel', value: fmtHuf(totals.revenue), sub: 'kiállított számlák', trend: trend?.revenue ?? null },
  ]

  const th: React.CSSProperties = { textAlign: 'left', color: 'var(--text2)', fontWeight: 600, padding: '0.55rem 1rem', fontSize: '0.68rem', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
  const tdNum: React.CSSProperties = { padding: '0.6rem 1rem', textAlign: 'right', color: 'var(--text)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }

  return (
    <div>
      <DateRangeControl />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {cards.map(c => (
          <div key={c.label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '1rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text2)', fontWeight: 600, marginBottom: 6 }}>{c.label}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text)', lineHeight: 1 }}>
              {c.value}{c.trend !== undefined && <TrendBadge pct={c.trend} />}
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text2)', marginTop: 5 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, color: 'var(--text)' }}>Telephelyenkénti bontás</h2>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                <th style={th}>TELEPHELY</th>
                <th style={{ ...th, textAlign: 'right' }}>FELVÉTELEK</th>
                <th style={{ ...th, textAlign: 'right' }}>IDŐPONTOK</th>
                <th style={{ ...th, textAlign: 'right' }}>MUNKATÁRS</th>
                <th style={{ ...th, textAlign: 'right' }}>ÁRBEVÉTEL</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '0.6rem 1rem' }}>
                    <Link href={`/dashboard/szervezet/riportok/${r.id}${linkQs ? `?${linkQs}` : ''}`} style={{ fontWeight: 600, color: 'var(--accent2)', textDecoration: 'none' }}>
                      {r.company || r.name || r.email}
                    </Link>
                    {r.isHead && <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 3, background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '0.62rem', fontWeight: 700 }}>SAJÁT</span>}
                    {r.deactivatedAt && <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 3, background: 'rgba(239,68,68,.12)', color: '#dc2626', fontSize: '0.62rem', fontWeight: 700 }}>INAKTÍV</span>}
                  </td>
                  <td style={tdNum}>{r.felv.toLocaleString('hu-HU')}</td>
                  <td style={tdNum}>{r.appt.toLocaleString('hu-HU')}</td>
                  <td style={tdNum}>{r.staff.toLocaleString('hu-HU')}</td>
                  <td style={tdNum}>{fmtHuf(r.revenue)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '2px solid var(--border)', background: 'var(--surface2)' }}>
                <td style={{ padding: '0.6rem 1rem', fontWeight: 700, color: 'var(--text)' }}>Összesen</td>
                <td style={{ ...tdNum, fontWeight: 700 }}>{totals.felv.toLocaleString('hu-HU')}</td>
                <td style={{ ...tdNum, fontWeight: 700 }}>{totals.appt.toLocaleString('hu-HU')}</td>
                <td style={{ ...tdNum, fontWeight: 700 }}>{totals.staff.toLocaleString('hu-HU')}</td>
                <td style={{ ...tdNum, fontWeight: 700 }}>{fmtHuf(totals.revenue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}
