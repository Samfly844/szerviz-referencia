// Tiszta (prisma-mentes) bevétel-trend és időszak-összehasonlító segédfüggvények.
// A statisztika oldal használja; külön modul a tesztelhetőségért (osztás-nullával,
// hónap-határok, gördülő ablak edge case-ek).

export interface RevenueRow {
  createdAt: Date
  amount: number
}

export interface MonthBucket {
  ym: string // 'YYYY-MM'
  label: string // rövid magyar hónapnév, pl. 'jún'
  total: number
}

const HU_MONTHS_SHORT = ['jan', 'feb', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szept', 'okt', 'nov', 'dec']

function ymOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Az utolsó `months` naptári hónap bevétel-összege, a legrégebbitől a jelenlegiig.
 * A `now` hónapja az utolsó elem. Üres hónap → total 0, hogy a görbe folytonos maradjon.
 */
export function monthlyRevenueBuckets(rows: RevenueRow[], now: Date, months = 6): MonthBucket[] {
  const buckets: MonthBucket[] = []
  const idx = new Map<string, number>()
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const ym = ymOf(d)
    idx.set(ym, buckets.length)
    buckets.push({ ym, label: HU_MONTHS_SHORT[d.getMonth()], total: 0 })
  }
  for (const r of rows) {
    const at = idx.get(ymOf(r.createdAt))
    if (at !== undefined) buckets[at].total += r.amount
  }
  return buckets
}

export interface PeriodDelta {
  current: number // gördülő [now-windowDays, now]
  previous: number // [now-2*windowDays, now-windowDays)
  deltaPct: number | null // null, ha previous == 0 (nincs értelmes bázis)
  direction: 'up' | 'down' | 'flat'
}

/**
 * Gördülő időszak-összehasonlítás: az utolsó `windowDays` nap vs. az azt megelőző
 * `windowDays` nap. deltaPct = round((current-previous)/previous*100).
 * Ha previous == 0: deltaPct = null; a direction az aktuális érték alapján 'up'/'flat'.
 */
export function rollingDelta(rows: RevenueRow[], now: Date, windowDays = 30): PeriodDelta {
  const ms = windowDays * 24 * 60 * 60 * 1000
  const nowMs = now.getTime()
  const curStart = nowMs - ms
  const prevStart = nowMs - 2 * ms
  let current = 0
  let previous = 0
  for (const r of rows) {
    const t = r.createdAt.getTime()
    if (t >= curStart && t <= nowMs) current += r.amount
    else if (t >= prevStart && t < curStart) previous += r.amount
  }
  if (previous === 0) {
    return { current, previous, deltaPct: null, direction: current > 0 ? 'up' : 'flat' }
  }
  const deltaPct = Math.round(((current - previous) / previous) * 100)
  const direction = current > previous ? 'up' : current < previous ? 'down' : 'flat'
  return { current, previous, deltaPct, direction }
}

/** Kompakt HUF-címke a trend-oszlopokhoz: 1 250 000 → '1,3 M', 350 000 → '350 e', 0 → '0'. */
export function formatCompactHuf(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace('.', ',')} M`
  if (amount >= 1_000) return `${Math.round(amount / 1_000)} e`
  return String(amount)
}
