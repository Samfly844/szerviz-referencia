import { redirect } from 'next/navigation'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess, isFeatureEnabled } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import Icon, { type IconName } from '@/app/_components/Icon'
import FeatureGate from '@/app/_components/FeatureGate'
import { monthlyRevenueBuckets, rollingDelta, formatCompactHuf, type RevenueRow } from '@/lib/revenueTrend'

export default async function StatisticsPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const sub = await getSubscription(session.userId)
  if (!sub || !sub.isActive) redirect('/')
  if (!canAccess(sub, 'statistics')) redirect('/')

  const userId = getWorkshopUserId(session)
  const now = new Date()
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const startOfYear = new Date(now.getFullYear(), 0, 1)
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1) // a trend legrégebbi hónapjának eleje

  const showAdvanced = isFeatureEnabled(sub, 'advanced_analytics')
  const showRevenue = isFeatureEnabled(sub, 'analytics_revenue')

  const [
    osszes, hoban, heten,
    ujak, elemzett, kikulve, elfogadva, elutasitva,
    totalAutok,
    appointments30,
    szamlakEv,
    alkatreszLow,
    allFelvetelek,
    autoFelvetelszam,
    keszitokGrouped,
    szamlakOsszes,
    szamlakTrendRows,
  ] = await Promise.all([
    prisma.felvetel.count({ where: { userId } }),
    prisma.felvetel.count({ where: { userId, createdAt: { gte: monthAgo } } }),
    prisma.felvetel.count({ where: { userId, createdAt: { gte: weekAgo } } }),
    prisma.felvetel.count({ where: { userId, statusz: 'uj' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'elemzett' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'kikulve' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'elfogadva' } }),
    prisma.felvetel.count({ where: { userId, statusz: 'elutasitva' } }),
    prisma.auto.count({ where: { userId } }),
    prisma.appointment.count({ where: { userId, datum: { gte: monthAgo } } }),
    prisma.szamla.aggregate({
      where: { userId, statusz: { in: ['KIALLITVA', 'FIZETVE'] }, createdAt: { gte: startOfYear } },
      _sum: { bruttoOsszeg: true },
    }).catch(() => ({ _sum: { bruttoOsszeg: null } })),
    prisma.alkatresz.findMany({ where: { userId }, select: { keszlet: true, minimumKeszlet: true } })
      .then(items => items.filter(i => i.minimumKeszlet > 0 && i.keszlet <= i.minimumKeszlet).length)
      .catch(() => 0),
    prisma.felvetel.findMany({
      where: { userId, createdAt: { gte: monthAgo } },
      select: { createdAt: true, ajanlat: true, statusz: true, megtekintetteDatum: true },
    }),
    prisma.felvetel.groupBy({
      by: ['autoId'],
      where: { userId, autoId: { not: null } },
      _count: { id: true },
    }).catch(() => [] as { autoId: string | null; _count: { id: number } }[]),
    // ADV-A3: Szerelő teljesítmény
    showAdvanced
      ? prisma.felvetel.groupBy({
          by: ['keszito'],
          where: { userId, keszito: { not: null }, createdAt: { gte: monthAgo } },
          _count: { id: true },
          orderBy: { _count: { id: 'desc' } },
        }).catch(() => [] as { keszito: string | null; _count: { id: number } }[])
      : Promise.resolve([] as { keszito: string | null; _count: { id: number } }[]),
    // ADV-A2: ajánlat → számla konverzió
    showAdvanced
      ? prisma.szamla.count({
          where: { userId, statusz: { in: ['KIALLITVA', 'FIZETVE'] }, createdAt: { gte: monthAgo } },
        }).catch(() => 0)
      : Promise.resolve(0),
    // ANA-P5: bevétel-trend sorai (utolsó 6 hónap) — csak Pro+ (analytics_revenue)
    showRevenue
      ? prisma.szamla.findMany({
          where: { userId, statusz: { in: ['KIALLITVA', 'FIZETVE'] }, createdAt: { gte: sixMonthsAgo } },
          select: { createdAt: true, bruttoOsszeg: true },
        })
          .then(rows => rows.map(r => ({ createdAt: r.createdAt, amount: Number(r.bruttoOsszeg) })))
          .catch(() => [] as RevenueRow[])
      : Promise.resolve([] as RevenueRow[]),
  ])

  // SaaS-operátori KPI-k (subscription-szintű platform-metrikák) SZÁNDÉKOSAN nincsenek
  // itt: azok nem tenant-adatok, a műhely statisztikáján nem jelenhetnek meg (CR-01).

  const elfogadasiArany = (elfogadva + elutasitva) > 0 ? Math.round((elfogadva / (elfogadva + elutasitva)) * 100) : 0
  const kikuldesArany = osszes > 0 ? Math.round(((kikulve + elfogadva + elutasitva) / osszes) * 100) : 0
  const eviBevétel = Number(szamlakEv._sum.bruttoOsszeg ?? 0)

  // ANA-P5: bevétel-trend (6 hó) + gördülő 30/30 napos összehasonlítás
  const revenueMonths = monthlyRevenueBuckets(szamlakTrendRows, now, 6)
  const revenueDelta = rollingDelta(szamlakTrendRows, now, 30)
  const maxMonthRevenue = Math.max(...revenueMonths.map(m => m.total), 1)

  // ANA-P3: visszatérő vs. új ügyfelek (autó alapján)
  const visszateroAutok = autoFelvetelszam.filter(a => a._count.id > 1).length
  const ujAutok = autoFelvetelszam.filter(a => a._count.id === 1).length
  const visszateroArany = (visszateroAutok + ujAutok) > 0
    ? Math.round((visszateroAutok / (visszateroAutok + ujAutok)) * 100)
    : 0

  // ADV-A1: KPI számítások
  const atlagAjanlatOsszeg = (() => {
    let sum = 0; let count = 0
    for (const f of allFelvetelek) {
      if (f.ajanlat) {
        try { const aj = JSON.parse(f.ajanlat) as { osszeg?: number }; if (aj.osszeg) { sum += aj.osszeg; count++ } } catch {}
      }
    }
    return count > 0 ? Math.round(sum / count) : 0
  })()

  // ADV-A2: ajánlat → számla arány
  const ajanlatKuldesek = kikulve + elfogadva + elutasitva
  const ajanlatSzamlaArany = ajanlatKuldesek > 0 ? Math.round((szamlakOsszes / ajanlatKuldesek) * 100) : 0

  const days30 = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (29 - i))
    d.setHours(0, 0, 0, 0)
    return d
  })

  const dailyData = days30.map(day => {
    const next = new Date(day)
    next.setDate(next.getDate() + 1)
    return allFelvetelek.filter(f => new Date(f.createdAt) >= day && new Date(f.createdAt) < next).length
  })
  const maxDaily = Math.max(...dailyData, 1)

  // Ajánlat bevétel az elmúlt 30 napban (elfogadott ajánlatokból)
  let ajanlat30 = 0
  for (const f of allFelvetelek) {
    if (f.statusz === 'elfogadva' && f.ajanlat) {
      try { const aj = JSON.parse(f.ajanlat) as { osszeg?: number }; ajanlat30 += aj.osszeg || 0 } catch {}
    }
  }

  // Konverziós tölcsér (elmúlt 30 nap): Kiküldve → Megnyitotta → Elfogadva.
  // "Megnyitotta" = az ügyfél átkattintott egy felvétel-linkre (megtekintetteDatum), VAGY
  // döntött (a gombbal el lehet fogadni média-kattintás nélkül is) — így a tölcsér monoton
  // marad (Elfogadva ≤ Megnyitotta ≤ Kiküldve). A Kiküldve→Megnyitotta esés a kézbesítési/bizalmi lyuk.
  let funnelSent = 0, funnelOpened = 0, funnelApproved = 0
  for (const f of allFelvetelek) {
    if (f.statusz !== 'kikulve' && f.statusz !== 'elfogadva' && f.statusz !== 'elutasitva') continue
    funnelSent++
    if (f.megtekintetteDatum || f.statusz === 'elfogadva' || f.statusz === 'elutasitva') funnelOpened++
    if (f.statusz === 'elfogadva') funnelApproved++
  }
  const funnelNotOpened = funnelSent - funnelOpened
  const funnelOpenRate = funnelSent > 0 ? Math.round((funnelOpened / funnelSent) * 100) : 0
  const funnelApprovedOfSent = funnelSent > 0 ? Math.round((funnelApproved / funnelSent) * 100) : 0
  const funnelApprovedOfOpened = funnelOpened > 0 ? Math.round((funnelApproved / funnelOpened) * 100) : 0
  const funnelStages = [
    { l: 'Kiküldve', v: funnelSent, pct: 100, color: 'var(--accent)' },
    { l: 'Megnyitotta', v: funnelOpened, pct: funnelOpenRate, color: '#a78bfa' },
    { l: 'Elfogadva', v: funnelApproved, pct: funnelApprovedOfSent, color: 'var(--success)' },
  ]

  const statuszData = [
    { l: 'Új', v: ujak, color: 'var(--accent)' },
    { l: 'Elemzett', v: elemzett, color: '#8b5cf6' },
    { l: 'Kiküldve', v: kikulve, color: 'var(--warning)' },
    { l: 'Elfogadva', v: elfogadva, color: 'var(--success)' },
    { l: 'Elutasítva', v: elutasitva, color: 'var(--error)' },
  ]

  function DonutChart({ pct, color, size = 64 }: { pct: number; color: string; size?: number }) {
    const r = (size - 10) / 2
    const circ = 2 * Math.PI * r
    const dash = (Math.min(pct, 100) / 100) * circ
    return (
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--bg2)" strokeWidth={7} />
          <circle cx={size/2} cy={size/2} r={r} fill="none" style={{ stroke: color }} strokeWidth={7}
            strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: size * 0.22, color: 'var(--text)', lineHeight: 1 }}>{pct}%</span>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title"><Icon name="chart" size={22} /> Statisztikák</div>
          <div className="page-subtitle">Felvételek összesítője és analitika</div>
        </div>
      </div>

      <div className="page-body">
        {alkatreszLow > 0 && (
          <div className="alert alert-warning mb-4" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="alert" size={16} />
            {alkatreszLow} alkatrész készlete elérte a minimum szintet.
          </div>
        )}

        <div className="stats-grid mb-6">
          {([
            { n: osszes,             l: 'Összes felvétel',   icon: 'video',        accent: 'var(--accent)' },
            { n: hoban,              l: 'Elmúlt 30 nap',     icon: 'calendar',     accent: '#a78bfa' },
            { n: `${elfogadasiArany}%`, l: 'Elfogadási arány', icon: 'check-circle', accent: 'var(--success)' },
            { n: totalAutok,         l: 'Nyilvántartott autó', icon: 'car',        accent: 'var(--accent)' },
            { n: appointments30,     l: 'Időpont (30 nap)',  icon: 'calendar',     accent: 'var(--warning)' },
          ] as { n: string | number; l: string; icon: IconName; accent: string }[]).map((s) => (
            <div key={s.l} className="stat-card">
              <div className="stat-icon" style={{
                color: s.accent,
                borderColor: `color-mix(in srgb, ${s.accent} 25%, transparent)`,
                background: `color-mix(in srgb, ${s.accent} 10%, transparent)`,
                width: 28, height: 28,
              }}>
                <Icon name={s.icon} size={14} />
              </div>
              <div className="stat-number" style={{ fontSize: '1.25rem', color: (typeof s.n === 'number' ? s.n > 0 : true) ? 'var(--text)' : 'var(--text2)' }}>{s.n}</div>
              <div className="stat-label" style={{ fontSize: '0.7rem' }}>{s.l}</div>
            </div>
          ))}
          <FeatureGate
            enabled={showRevenue}
            requiredPlan="PROFESSIONAL"
            title="Bevétel-analitika"
          >
            <div className="stat-card">
              <div className="stat-icon" style={{
                color: 'var(--success)',
                borderColor: 'color-mix(in srgb, var(--success) 25%, transparent)',
                background: 'color-mix(in srgb, var(--success) 10%, transparent)',
              }}>
                <Icon name="money" size={20} />
              </div>
              <div className="stat-number" style={{ fontSize: '1.1rem' }}>
                {eviBevétel > 0 ? `${eviBevétel.toLocaleString('hu-HU')} Ft` : '–'}
              </div>
              <div className="stat-label">Számlázott ({now.getFullYear()})</div>
            </div>
          </FeatureGate>
        </div>

        {funnelSent > 0 && (
          <div className="card mb-6">
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="trending-up" size={14} /></span>
              Ajánlat-tölcsér – elmúlt 30 nap
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1.25rem' }}>
              A kiküldött ajánlatok útja a döntésig. „Megnyitotta" = az ügyfél megnézte a felvételt (vagy már döntött).
            </div>

            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', margin: '1rem 0' }}>
              {funnelStages.map(s => (
                <div key={s.l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <DonutChart pct={s.pct} color={s.color} size={72} />
                  <div style={{ fontSize: '0.75rem', color: 'var(--text2)', fontWeight: 600 }}>{s.l}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.875rem' }}>{s.v} db</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem', marginTop: '1.25rem' }}>
              <div style={{ textAlign: 'center', padding: '0.5rem 0.75rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: funnelOpenRate >= 60 ? 'var(--success)' : 'var(--warning)' }}>{funnelOpenRate}%</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>Megnyitási arány</div>
              </div>
              <div style={{ textAlign: 'center', padding: '0.5rem 0.75rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>{funnelApprovedOfOpened}%</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>Megnyitásból elfogadva</div>
              </div>
              {showRevenue && (
                <div style={{ textAlign: 'center', padding: '0.5rem 0.75rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>{ajanlat30.toLocaleString('hu-HU')} Ft</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>Elfogadott ajánlatok értéke</div>
                </div>
              )}
            </div>

            {funnelNotOpened > 0 && (
              <div className="alert alert-warning" style={{ marginTop: '1.25rem', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <Icon name="alert" size={16} />
                <span style={{ fontSize: '0.8125rem' }}>
                  <strong>{funnelNotOpened} kiküldött ajánlatot meg sem nyitottak</strong> (a kiküldöttek {100 - funnelOpenRate}%-a).
                  Itt veszíted a legtöbb bevételt — a bizalmi kézbesítés (felismerhető feladó-név, rendszám az üzenetben) ezt hivatott javítani.
                </span>
              </div>
            )}
          </div>
        )}

        {/* ANA-P5: Bevétel-trend (6 hó) + gördülő 30/30 napos összehasonlítás — Pro+ */}
        <div className="mb-6">
        <FeatureGate
          enabled={showRevenue}
          requiredPlan="PROFESSIONAL"
          title="Bevétel-trend"
        >
          <div className="card">
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--success)' }}><Icon name="trending-up" size={14} /></span>
              Bevétel-trend – utolsó 6 hónap
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1rem' }}>
              Kiállított és fizetett számlák bruttó összege havonta.
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: '0.25rem' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', fontWeight: 700 }}>
                {revenueDelta.current.toLocaleString('hu-HU')} Ft
              </div>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>elmúlt 30 nap</span>
              {(() => {
                const up = revenueDelta.direction === 'up'
                const down = revenueDelta.direction === 'down'
                const color = up ? 'var(--success)' : down ? 'var(--error)' : 'var(--text2)'
                const arrow = up ? '↑' : down ? '↓' : '→'
                const label = revenueDelta.deltaPct === null ? 'új időszak' : `${Math.abs(revenueDelta.deltaPct)}%`
                return (
                  <span style={{
                    fontSize: '0.8125rem', fontWeight: 700, color,
                    background: `color-mix(in srgb, ${color} 12%, transparent)`,
                    padding: '0.125rem 0.5rem', borderRadius: 'var(--radius-sm)',
                  }}>
                    {arrow} {label}
                  </span>
                )
              })()}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginBottom: '1.25rem' }}>
              előző 30 nap: {revenueDelta.previous.toLocaleString('hu-HU')} Ft
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 140 }}>
              {revenueMonths.map(m => (
                <div key={m.ym} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                  <div style={{ fontSize: '0.625rem', color: 'var(--text3)', whiteSpace: 'nowrap', minHeight: '0.8rem' }}>
                    {m.total > 0 ? formatCompactHuf(m.total) : ''}
                  </div>
                  <div style={{
                    width: '100%',
                    height: `${Math.max((m.total / maxMonthRevenue) * 100, 2)}%`,
                    background: m.total > 0 ? 'linear-gradient(180deg, var(--success), color-mix(in srgb, var(--success) 55%, transparent))' : 'var(--border)',
                    borderRadius: '4px 4px 0 0',
                    minHeight: 2,
                    transition: 'height 0.5s',
                  }} title={`${m.label}: ${m.total.toLocaleString('hu-HU')} Ft`} />
                  <div style={{ fontSize: '0.6875rem', color: 'var(--text2)', fontWeight: 600 }}>{m.label}</div>
                </div>
              ))}
            </div>
          </div>
        </FeatureGate>
        </div>

        <div className="split-2-1 mb-6">
          <div className="card">
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="trending-up" size={14} /></span>
              Napi felvételek – elmúlt 30 nap
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1rem' }}>
              Összesen: {hoban} felvétel
              {showRevenue && ajanlat30 > 0 && ` · Ajánlat bevétel: ${ajanlat30.toLocaleString('hu-HU')} Ft`}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120 }}>
              {dailyData.map((val, i) => (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, height: '100%', justifyContent: 'flex-end' }}>
                  <div style={{
                    width: '100%',
                    height: `${Math.max((val / maxDaily) * 100, 2)}px`,
                    background: val > 0 ? 'linear-gradient(180deg, var(--accent), var(--accent2))' : 'var(--border)',
                    borderRadius: '3px 3px 0 0',
                    minHeight: 2,
                  }} title={`${days30[i].toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' })}: ${val}`} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.5rem', fontSize: '0.625rem', color: 'var(--text3)' }}>
              <span>{days30[0].toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' })}</span>
              <span>Ma</span>
            </div>
          </div>

          <div className="card">
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="grid" size={14} /></span>
              Státusz megoszlás
            </div>
            {statuszData.map(s => (
              <div key={s.l} style={{ marginBottom: '0.875rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', marginBottom: '0.25rem' }}>
                  <span style={{ color: 'var(--text2)' }}>{s.l}</span>
                  <span style={{ fontWeight: 700, color: s.color }}>{s.v}</span>
                </div>
                <div style={{ height: 6, background: 'var(--bg2)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: osszes > 0 ? `${(s.v / osszes) * 100}%` : '0%',
                    background: s.color,
                    borderRadius: 3,
                    transition: 'width 0.5s',
                  }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card mb-6">
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="grid" size={14} /></span>
            Összesítő
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem' }}>
            {([
              { l: 'Ezen a héten',        v: heten,                    icon: 'calendar',     accent: 'var(--accent)' },
              { l: 'Elfogadva összesen',  v: elfogadva,                icon: 'check-circle', accent: 'var(--success)' },
              { l: 'Elutasítva összesen', v: elutasitva,               icon: 'x-circle',     accent: 'var(--error)' },
              { l: 'Kiküldési arány',     v: `${kikuldesArany}%`,      icon: 'mail',         accent: '#a78bfa' },
            ] as { l: string; v: string | number; icon: IconName; accent: string }[]).map(s => (
              <div key={s.l} style={{ textAlign: 'center', padding: '1rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.5rem' }}>
                  <div className="stat-icon" style={{
                    marginBottom: 0,
                    color: s.accent,
                    borderColor: `color-mix(in srgb, ${s.accent} 25%, transparent)`,
                    background: `color-mix(in srgb, ${s.accent} 10%, transparent)`,
                  }}>
                    <Icon name={s.icon} size={18} />
                  </div>
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', fontWeight: 700 }}>{s.v}</div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>{s.l}</div>
              </div>
            ))}
          </div>
        </div>

        {/* KPI összefoglaló — visszatérő ügyfelek + alkatrész */}
        {showRevenue && (
          <div className="card mb-6">
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.875rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="users" size={14} /></span>
              Ügyfél &amp; Készlet KPI
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem' }}>
              <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <DonutChart pct={visszateroArany} color="var(--accent)" size={56} />
                <div style={{ fontSize: '0.72rem', color: 'var(--text2)', marginTop: 4 }}>Visszatérő ügyfél</div>
              </div>
              <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: visszateroAutok > 0 ? 'var(--success)' : 'var(--text2)' }}>{visszateroAutok}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>Visszatérő jármű</div>
              </div>
              <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: ujAutok > 0 ? 'var(--accent)' : 'var(--text2)' }}>{ujAutok}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>Új jármű (összes)</div>
              </div>
              {alkatreszLow > 0 && (
                <div style={{ textAlign: 'center', padding: '0.5rem', background: 'rgba(239,68,68,0.07)', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(239,68,68,0.2)' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, color: 'var(--error, #ef4444)' }}>{alkatreszLow}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>Alacsony készlet</div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ADV-A1, A2, A3: Enterprise KPI + konverzió + szerelő teljesítmény */}
        {/* A margó a FeatureGate KÖRÉ kerül, hogy zárolt (UpgradePrompt) és feloldott állapotban is egységes legyen a térköz */}
        <div className="mb-6">
        <FeatureGate
          enabled={showAdvanced}
          requiredPlan="PREMIUM"
          title="Fejlett analitika (Premium)"
        >
          <div className="card">
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="trending-up" size={14} /></span>
              KPI áttekintő
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              {([
                { l: 'Átlag ajánlat', v: atlagAjanlatOsszeg > 0 ? `${atlagAjanlatOsszeg.toLocaleString('hu-HU')} Ft` : '–', icon: 'money' as IconName },
                { l: 'Ajánlat→számla %', v: `${ajanlatSzamlaArany}%`, icon: 'receipt' as IconName },
                { l: 'Számlák (30 nap)', v: szamlakOsszes, icon: 'receipt' as IconName },
                { l: 'Kiküldési arány', v: `${kikuldesArany}%`, icon: 'mail' as IconName },
              ]).map(s => (
                <div key={s.l} style={{ textAlign: 'center', padding: '0.875rem', background: 'var(--bg2)', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ marginBottom: '0.25rem', display: 'flex', justifyContent: 'center', color: 'var(--accent)' }}>
                    <Icon name={s.icon} size={20} />
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700 }}>{s.v}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text2)' }}>{s.l}</div>
                </div>
              ))}
            </div>

            {keszitokGrouped.length > 0 && (
              <>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '0.75rem', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name="users" size={16} /> Szerelő teljesítmény (elmúlt 30 nap)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                  {keszitokGrouped.slice(0, 8).map((k, i) => {
                    const maxK = keszitokGrouped[0]._count.id
                    return (
                      <div key={k.keszito ?? i}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', marginBottom: '0.2rem' }}>
                          <span style={{ color: 'var(--text2)' }}>{k.keszito || '(névtelen)'}</span>
                          <span style={{ fontWeight: 700 }}>{k._count.id} db</span>
                        </div>
                        <div style={{ height: 5, background: 'var(--border2)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{
                            height: '100%',
                            width: `${Math.round((k._count.id / maxK) * 100)}%`,
                            background: i === 0 ? 'var(--accent)' : 'var(--border)',
                            borderRadius: 3,
                            transition: 'width 0.4s',
                          }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        </FeatureGate>
        </div>

        {/* ANA-P3 + ANA-P4: Visszatérő ügyfelek + ajánlat konverzió — Pro/Enterprise */}
        <FeatureGate
          enabled={showRevenue}
          requiredPlan="PROFESSIONAL"
          title="Ügyfél- és konverzió analitika"
        >
          <div className="split-2-1">
            <div className="card">
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="users" size={14} /></span>
                Visszatérő vs. új ügyfelek
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1.25rem' }}>
                Autó alapján — összes idő
              </div>
              <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1rem' }}>
                <div style={{ textAlign: 'center', flex: 1 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, color: 'var(--accent)' }}>
                    {visszateroArany}%
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>Visszatérő</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text3)' }}>{visszateroAutok} autó</div>
                </div>
                <div style={{ textAlign: 'center', flex: 1 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, color: 'var(--text)' }}>
                    {100 - visszateroArany}%
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>Új</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text3)' }}>{ujAutok} autó</div>
                </div>
              </div>
              <div style={{ height: 8, background: 'var(--bg2)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  width: `${visszateroArany}%`,
                  background: 'var(--accent)',
                  borderRadius: 4,
                  transition: 'width 0.5s',
                }} />
              </div>
            </div>

            <div className="card">
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="receipt" size={14} /></span>
                Ajánlat konverzió
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginBottom: '1.25rem' }}>
                Kiküldött → elfogadott arány
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.5rem', fontWeight: 700, color: elfogadasiArany >= 50 ? 'var(--success)' : 'var(--warning)' }}>
                  {elfogadasiArany}%
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)', marginTop: '0.25rem' }}>
                  {elfogadva} elfogadva / {elfogadva + elutasitva} döntött
                </div>
              </div>
            </div>
          </div>
        </FeatureGate>
      </div>
    </>
  )
}
