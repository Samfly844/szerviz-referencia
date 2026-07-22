import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'
import Icon from '@/app/_components/Icon'
import InstallAppCard from '@/app/_components/InstallAppCard'
import FeedbackSurveyTrigger from '@/app/_components/FeedbackSurveyTrigger'
import OnboardingSection from './OnboardingSection'
import MfaNudge from './MfaNudge'
import RecurringProblemsWidget from './_components/RecurringProblemsWidget'

interface Props {
  searchParams: Promise<{
    success?: string; changed?: string; downgrade?: string
    sp_success?: string; sp_canceled?: string; sp_error?: string
  }>
}

export default async function DashboardPage({ searchParams }: Props) {
  const params = await searchParams
  const session = await getSession()
  if (!session) redirect('/login')

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub) redirect('/login')

  const now = new Date()
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const todayStart = new Date(now)
  todayStart.setHours(0, 0, 0, 0)

  const [total, ujak, kikulve, elfogadva, autokDb, heti] = await Promise.all([
    prisma.felvetel.count({ where: { userId: ownerId } }),
    prisma.felvetel.count({ where: { userId: ownerId, statusz: 'uj' } }),
    prisma.felvetel.count({ where: { userId: ownerId, statusz: 'kikulve' } }),
    prisma.felvetel.count({ where: { userId: ownerId, statusz: 'elfogadva' } }),
    prisma.auto.count({ where: { userId: ownerId } }),
    prisma.felvetel.findMany({
      where: { userId: ownerId, createdAt: { gte: weekAgo } },
      select: { createdAt: true },
    }),
  ])

  const [utolso6, obUser, obIdopont, hetUj, hetKikulve, hetElfogadva] = await Promise.all([
    prisma.felvetel.findMany({
      where: { userId: ownerId },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: {
        id: true, rendszam: true, ugyfelNev: true, statusz: true, createdAt: true,
      },
    }),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { name: true, company: true },
    }),
    prisma.appointment.count({ where: { userId: ownerId }, take: 1 }),
    prisma.felvetel.findMany({ where: { userId: ownerId, statusz: 'uj', createdAt: { gte: weekAgo } }, select: { createdAt: true } }),
    prisma.felvetel.findMany({ where: { userId: ownerId, statusz: 'kikulve', createdAt: { gte: weekAgo } }, select: { createdAt: true } }),
    prisma.felvetel.findMany({ where: { userId: ownerId, statusz: 'elfogadva', createdAt: { gte: weekAgo } }, select: { createdAt: true } }),
  ])

  // Build 7-day chart data
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (6 - i))
    d.setHours(0, 0, 0, 0)
    return d
  })

  const hetData = days.map(day => {
    const next = new Date(day)
    next.setDate(next.getDate() + 1)
    return heti.filter(f => new Date(f.createdAt) >= day && new Date(f.createdAt) < next).length
  })

  const maxHet = Math.max(...hetData, 1)

  // SVG line chart path builder
  const chartW = 560
  const chartH = 90
  const padL = 8; const padR = 8; const padT = 8; const padB = 24
  const innerW = chartW - padL - padR
  const innerH = chartH - padT - padB
  const pts = hetData.map((v, i) => ({
    x: padL + (hetData.length === 1 ? innerW / 2 : (i / (hetData.length - 1)) * innerW),
    y: padT + innerH - (v / maxHet) * innerH,
  }))

  // Smooth cubic bezier
  function smoothPath(points: {x: number; y: number}[]) {
    if (points.length < 2) return `M${points[0].x},${points[0].y}`
    let d = `M${points[0].x},${points[0].y}`
    for (let i = 1; i < points.length; i++) {
      const p0 = points[i - 1], p1 = points[i]
      const cp1x = p0.x + (p1.x - p0.x) * 0.45
      const cp2x = p1.x - (p1.x - p0.x) * 0.45
      d += ` C${cp1x},${p0.y} ${cp2x},${p1.y} ${p1.x},${p1.y}`
    }
    return d
  }

  const linePath = smoothPath(pts)
  const areaPath = `${linePath} L${pts[pts.length - 1].x},${chartH - padB} L${pts[0].x},${chartH - padB} Z`

  function makeDayData(records: { createdAt: Date | string }[], dayArr: Date[]) {
    return dayArr.map(day => {
      const next = new Date(day); next.setDate(next.getDate() + 1)
      return records.filter(r => new Date(r.createdAt) >= day && new Date(r.createdAt) < next).length
    })
  }
  const ujDayData = makeDayData(hetUj, days)
  const kikulveDayData = makeDayData(hetKikulve, days)
  const elfogadvaDayData = makeDayData(hetElfogadva, days)

  function Sparkline({ data, color }: { data: number[]; color: string }) {
    const max = Math.max(...data, 1)
    const sparkPts = data.map((v, i) => {
      const x = 4 + (data.length === 1 ? 192 : (i / (data.length - 1)) * 192)
      const y = 24 - (v / max) * 18
      return `${x.toFixed(1)},${y.toFixed(1)}`
    }).join(' ')
    return (
      <svg viewBox="0 0 200 28" style={{ width: '100%', height: 28, display: 'block', marginTop: 10 }} aria-hidden="true">
        <polyline points={sparkPts} fill="none" style={{ stroke: color }} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      </svg>
    )
  }

  function DonutChart({ rate, gradient = true }: { rate: number; gradient?: boolean }) {
    const size = 120, strokeW = 12, r = (size - strokeW) / 2
    const circ = 2 * Math.PI * r
    const filled = Math.max(0, Math.min(rate / 100, 1)) * circ
    const offset = circ * 0.25
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id="dgrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#0D9488" />
            <stop offset="0.5" stopColor="#2DD4BF" />
            <stop offset="1" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--donut-track)' }} strokeWidth={strokeW} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={gradient ? 'url(#dgrad)' : 'rgba(255,255,255,0.08)'} strokeWidth={strokeW}
          strokeDasharray={`${filled.toFixed(2)} ${circ.toFixed(2)}`}
          strokeDashoffset={offset.toFixed(2)} strokeLinecap="round" />
      </svg>
    )
  }

  const BADGE: Record<string, [string, string]> = {
    uj: ['badge-uj', 'Új'],
    elemzett: ['badge-elemzett', 'Elemzett'],
    kikulve: ['badge-kikulve', 'Kiküldve'],
    elfogadva: ['badge-elfogadva', 'Elfogadva'],
    elutasitva: ['badge-elutasitva', 'Elutasítva'],
  }

  const canCreate = canAccess(sub, 'felvetelek_new')

  const trialAgeDays = sub.status === 'TRIAL' && sub.trialDaysLeft !== null
    ? Math.max(0, 30 - sub.trialDaysLeft)
    : 0
  const showFeedbackSurvey = sub.status === 'TRIAL' && sub.isActive && trialAgeDays >= 21

  const obSteps = [
    { id: 'felvetel', label: 'Első felvétel rögzítve', done: total > 0, href: '/dashboard/munkak' },
    { id: 'idopont', label: 'Időpontfoglalás beállítva', done: obIdopont > 0, href: '/dashboard/appointments' },
    // REFERENCIA/DEMO: a „Profil" (Beállítások) és „Előfizetés" onboarding-lépések eltávolítva.
  ]
  const obDone = obSteps.filter(s => s.done).length
  const showOnboarding = obDone < obSteps.length

  const hour = now.getHours()
  const greeting = hour < 12 ? 'Jó reggelt' : hour < 18 ? 'Jó napot' : 'Jó estét'
  const userName = obUser?.company || obUser?.name || session.email.split('@')[0]
  const approvalRate = total > 0 ? Math.round((elfogadva / total) * 100) : 0

  return (
    <>
      {showFeedbackSurvey && <FeedbackSurveyTrigger trialAgeDays={trialAgeDays} />}

      {/* ── PREMIUM HERO HEADER ── */}
      <div className="dashboard-hero">
        <div className="dashboard-hero-row">
          <div>
            <div className="dashboard-hero-eyebrow">
              <span className="dashboard-hero-eyebrow-dot" />
              Operatív áttekintés
            </div>
            <div className="dashboard-hero-greeting">
              {greeting}, {userName}!
            </div>
            <div className="dashboard-hero-date">
              <Icon name="calendar" size={12} />
              {now.toLocaleDateString('hu-HU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              {ujak > 0 && (
                <span style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--warning)', fontWeight: 600, fontSize: '0.8125rem' }}>
                  <Icon name="clock" size={12} />
                  {ujak} várakozó
                </span>
              )}
            </div>

            {total > 0 && (
              <div className="dashboard-hero-stats">
                <span className="hero-stat-chip hero-stat-chip-total">
                  <Icon name="video" size={12} />
                  {total} összes
                </span>
                {ujak > 0 && (
                  <span className="hero-stat-chip hero-stat-chip-pending">
                    <Icon name="clock" size={12} />
                    {ujak} várakozik
                  </span>
                )}
                {kikulve > 0 && (
                  <span className="hero-stat-chip hero-stat-chip-sent">
                    <Icon name="mail" size={12} />
                    {kikulve} kiküldve
                  </span>
                )}
                {elfogadva > 0 && (
                  <span className="hero-stat-chip hero-stat-chip-accepted">
                    <Icon name="check-circle" size={12} />
                    {elfogadva} elfogadva
                  </span>
                )}
                {elfogadva > 0 && (
                  <span className="hero-stat-chip hero-stat-chip-rate">
                    {approvalRate}% elfogadási arány
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="page-body">
        {/* REFERENCIA/DEMO: a fizetési (Stripe/SimplePay) sikeres/hibás visszajelző sávok eltávolítva. */}

        {/* Onboarding checklist — elrejthető */}
        {showOnboarding && (
          <OnboardingSection steps={obSteps} done={obDone} />
        )}

        {/* Opcionális, kihagyható MFA-felajánlás (csak ha még nincs MFA) */}
        <MfaNudge />

        <div className="mb-6">
          <InstallAppCard />
        </div>

        {/* Trial sáv — karcsú, egy-kattintásos (részletek a pricing oldalon) */}
        {sub.plan === 'TRIAL' && (() => {
          const urgent = sub.trialDaysLeft !== null && sub.trialDaysLeft <= 5
          return (
            <div className="trial-banner mb-6" style={{
              borderColor: urgent ? 'rgba(251,191,36,0.4)' : 'var(--border2)',
              background: urgent ? 'rgba(251,191,36,0.05)' : 'var(--accent-soft)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span className="icon-box" style={{ color: urgent ? 'var(--warning)' : 'var(--accent)', flexShrink: 0 }}>
                  <Icon name="star" size={18} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="trial-text" style={{ color: urgent ? 'var(--warning)' : 'var(--accent)' }}>
                    {urgent ? `Csak ${sub.trialDaysLeft} nap maradt a próbaidőből!` : 'Próbaidő aktív – válassz csomagot'}
                  </div>
                  <div className="trial-sub">
                    {urgent
                      ? 'Aktiválj előfizetést, hogy ne veszítsd el az adataidat.'
                      : 'VideoCheck, CRM és időpontkezelés egy rendszerben — Startertől Enterprise-ig.'}
                  </div>
                </div>
              </div>
              <Link href="/dashboard/pricing" className="btn btn-primary btn-sm" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                Csomagok megtekintése →
              </Link>
            </div>
          )
        })()}

        {sub.plan === 'VIDEOCHECK' && sub.status === 'ACTIVE' && (
          <div className="card mb-6" style={{ borderColor: 'var(--border2)', background: 'var(--accent-soft)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.9375rem', marginBottom: 3 }}>
                  SMS értesítő és naptár-szinkron?
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  Váltj Pro csomagra — SMS értesítők, naptár, munkalap-sablonok és bevételi riportok.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <Link href="/dashboard/addons" className="btn btn-ghost btn-sm">Add-onok</Link>
                <Link href="/dashboard/pricing" className="btn btn-primary btn-sm">Pro-ra váltás</Link>
              </div>
            </div>
          </div>
        )}

        {sub.plan === 'PROFESSIONAL' && sub.status === 'ACTIVE' && (
          <div className="card mb-6" style={{ borderColor: 'rgba(139,92,246,0.18)', background: 'rgba(139,92,246,0.02)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.9375rem', marginBottom: 3 }}>
                  White-label arculat vagy AI-modul?
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  Enterprise csomag: saját márkanév, AI-alapú videoellenőrzés, több telephely.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <Link href="/dashboard/addons" className="btn btn-ghost btn-sm">Add-onok</Link>
                <Link href="/dashboard/pricing" className="btn btn-primary btn-sm" style={{ background: 'linear-gradient(135deg,#7c3aed,#4f46e5)' }}>Enterprise</Link>
              </div>
            </div>
          </div>
        )}

        {/* ── STAT KÁRTYÁK ── */}
        <div className="stats-grid mb-6">
          {([
            { n: total,     l: 'Összes felvétel', icon: 'video',        accent: 'var(--accent)',  sparkData: hetData },
            { n: ujak,      l: 'Várakozik',        icon: 'clock',        accent: 'var(--cyan)',    sparkData: ujDayData },
            { n: kikulve,   l: 'Kiküldve',         icon: 'mail',         accent: 'var(--accent2)', sparkData: kikulveDayData },
            { n: elfogadva, l: 'Elfogadva',        icon: 'check-circle', accent: '#34D399', sparkData: elfogadvaDayData },
          ] as { n: number; l: string; icon: import('@/app/_components/Icon').IconName; accent: string; sparkData: number[] }[]).map((s) => (
            <div key={s.l} className="stat-card">
              <div className="stat-icon" style={{
                color: s.accent,
                borderColor: `color-mix(in srgb, ${s.accent} 25%, transparent)`,
                background: `color-mix(in srgb, ${s.accent} 10%, transparent)`,
              }}>
                <Icon name={s.icon} size={20} />
              </div>
              <div className="stat-number" style={{ color: s.n > 0 ? 'var(--text)' : 'var(--text2)' }}>{s.n}</div>
              <div className="stat-label">{s.l}</div>
              <Sparkline data={s.sparkData} color={s.accent} />
            </div>
          ))}
        </div>

        <div className="grid-responsive-2 mb-6">
          {/* ── SVG LINE CHART ── */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.125rem', gap: 12 }}>
              <div>
                <span className="card-eyebrow">Trend · 7 nap</span>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="trending-up" size={14} /></span>
                  Videók – elmúlt 7 nap
                </div>
              </div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text3)', fontWeight: 600, whiteSpace: 'nowrap', marginTop: '1.35rem' }}>
                {heti.length} ezen a héten
              </span>
            </div>
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="chart-premium"
              style={{ height: 90 }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="chartAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {/* Grid lines */}
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <line
                  key={f}
                  x1={padL} y1={padT + innerH * (1 - f)}
                  x2={chartW - padR} y2={padT + innerH * (1 - f)}
                  className="chart-grid-line"
                />
              ))}
              {/* Area fill */}
              <path d={areaPath} className="chart-premium-area" />
              {/* Line */}
              <path d={linePath} className="chart-premium-line" />
              {/* Dots + labels */}
              {pts.map((p, i) => (
                <g key={i}>
                  {hetData[i] > 0 && (
                    <circle cx={p.x} cy={p.y} r={3.5} className="chart-premium-dot" />
                  )}
                  <text
                    x={p.x}
                    y={chartH - 4}
                    className="chart-label-x"
                  >
                    {days[i].toLocaleDateString('hu-HU', { month: 'numeric', day: 'numeric' })}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          {/* ── MŰHELY ÁLLAPOT + DONUT ── */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            <span className="card-eyebrow">Állapot</span>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="grid" size={14} /></span>
              Műhely állapot
            </div>

            {/* Donut chart + felirat */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: '1.25rem' }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <DonutChart rate={approvalRate} gradient={elfogadva > 0} />
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.25rem', lineHeight: 1, color: elfogadva > 0 ? 'var(--accent)' : 'var(--text3)' }}>
                    {total > 0 ? `${approvalRate}%` : '—'}
                  </div>
                  <div style={{ fontSize: '0.5625rem', color: 'var(--text3)', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    elfogadva
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  <span style={{ color: 'var(--success)', fontWeight: 700 }}>{elfogadva}</span> elfogadva
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  <span style={{ color: 'var(--cyan)', fontWeight: 700 }}>{ujak}</span> várakozik
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                  <span style={{ color: 'var(--text)', fontWeight: 700 }}>{total}</span> összesen
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {([
                { label: 'Nyilvántartott autó',    value: autokDb,                              icon: 'car',         href: '/dashboard/munkak',     color: 'var(--accent)' },
                { label: 'Ezen a héten feltöltve', value: heti.length,                          icon: 'calendar',    href: '/dashboard/munkak',      color: heti.length > 0 ? 'var(--success)' : 'var(--text3)' },
                { label: 'Elfogadási arány',        value: total > 0 ? `${approvalRate}%` : '–', icon: 'trending-up', href: '/dashboard/statistics',  color: elfogadva > 0 ? 'var(--success)' : 'var(--text3)' },
              ] as { label: string; value: string | number; icon: import('@/app/_components/Icon').IconName; href: string; color: string }[]).map((row) => (
                <Link key={row.label} href={row.href} className="ops-row" style={{ textDecoration: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
                    <span style={{ color: row.color, display: 'inline-flex' }}><Icon name={row.icon} size={14} /></span>
                    {row.label}
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: row.color, fontSize: '1.0625rem' }}>
                    {row.value}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* ── ISMÉTLŐDŐ PROBLÉMÁK WIDGET ── */}
        <div className="mb-6">
          <RecurringProblemsWidget />
        </div>

        {/* ── LEGUTÓBBI FELVÉTELEK ── */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.875rem', gap: 12 }}>
            <div>
              <span className="card-eyebrow">Aktivitás</span>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="icon-box icon-box-sm" style={{ color: 'var(--accent)' }}><Icon name="video" size={14} /></span>
                Legutóbbi felvételek
              </div>
            </div>
            <Link href="/dashboard/munkak" className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Összes megtekintése
              <Icon name="arrow-right" size={13} />
            </Link>
          </div>

          {utolso6.length === 0 ? (
            <div className="empty-state" style={{ padding: '2.5rem 1rem' }}>
              <div className="empty-state-icon"><Icon name="video" size={28} strokeWidth={1.5} /></div>
              <div className="empty-state-title">Még nincs feltöltött felvétel</div>
              <div className="empty-state-desc">Rögzítsd az első VideoChecket, és kövesd nyomon az ügyfelek visszajelzéseit.</div>
              {canCreate && (
                <Link href="/dashboard/munkak" className="btn btn-primary btn-sm" style={{ marginTop: '0.75rem' }}>
                  Első felvétel rögzítése
                </Link>
              )}
            </div>
          ) : (
            <div>
              {utolso6.map((f, idx) => {
                const [cls, label] = BADGE[f.statusz] ?? ['badge-uj', f.statusz]
                return (
                  <Link
                    key={f.id}
                    href={`/dashboard/videocheck/${f.id}`}
                    className="activity-row"
                  >
                    <div className="activity-thumb">
                      <Icon name="video" size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="activity-plate">{f.rendszam}</div>
                      <div className="activity-meta">
                        {f.ugyfelNev && <span>{f.ugyfelNev} · </span>}
                        {new Date(f.createdAt).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <span className={`badge ${cls} badge-dot`}>{label}</span>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
