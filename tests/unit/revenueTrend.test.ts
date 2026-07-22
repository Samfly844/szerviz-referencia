import { describe, it, expect } from 'vitest'
import { monthlyRevenueBuckets, rollingDelta, formatCompactHuf, type RevenueRow } from '../../lib/revenueTrend'

// Helyi (TZ-független) dátumkonstruktor: hónap 0-indexelt (5 = június).
const d = (y: number, m: number, day: number) => new Date(y, m, day)

describe('monthlyRevenueBuckets', () => {
  const now = d(2026, 5, 15) // 2026. június 15.

  it('pontosan `months` buckete ad, a now hónapja az utolsó', () => {
    const b = monthlyRevenueBuckets([], now, 6)
    expect(b).toHaveLength(6)
    expect(b.map(x => x.ym)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'])
    expect(b.map(x => x.label)).toEqual(['jan', 'feb', 'márc', 'ápr', 'máj', 'jún'])
  })

  it('üres sorokra minden total 0', () => {
    expect(monthlyRevenueBuckets([], now, 6).every(x => x.total === 0)).toBe(true)
  })

  it('a megfelelő hónapba összegez', () => {
    const rows: RevenueRow[] = [
      { createdAt: d(2026, 5, 1), amount: 100 },
      { createdAt: d(2026, 5, 20), amount: 50 },
      { createdAt: d(2026, 3, 5), amount: 30 },
    ]
    const b = monthlyRevenueBuckets(rows, now, 6)
    expect(b.find(x => x.ym === '2026-06')!.total).toBe(150)
    expect(b.find(x => x.ym === '2026-04')!.total).toBe(30)
    expect(b.find(x => x.ym === '2026-05')!.total).toBe(0)
  })

  it('az ablakon kívüli sorokat figyelmen kívül hagyja', () => {
    const rows: RevenueRow[] = [{ createdAt: d(2025, 11, 1), amount: 999 }] // 2025. dec — kívül esik
    const b = monthlyRevenueBuckets(rows, now, 6)
    expect(b.reduce((s, x) => s + x.total, 0)).toBe(0)
  })

  it('hónap-aluláfordulás évhatárral helyes (jan → előző év)', () => {
    const jan = d(2026, 0, 10) // 2026. január
    const b = monthlyRevenueBuckets([], jan, 3)
    expect(b.map(x => x.ym)).toEqual(['2025-11', '2025-12', '2026-01'])
  })
})

describe('rollingDelta', () => {
  const now = d(2026, 5, 30) // június 30.

  it('aktuális vs. előző ablak + delta százalék', () => {
    const rows: RevenueRow[] = [
      { createdAt: d(2026, 5, 20), amount: 100 }, // current
      { createdAt: d(2026, 5, 29), amount: 50 }, // current
      { createdAt: d(2026, 4, 20), amount: 80 }, // previous (~40 nap)
      { createdAt: d(2026, 2, 1), amount: 999 }, // kívül
    ]
    const r = rollingDelta(rows, now, 30)
    expect(r.current).toBe(150)
    expect(r.previous).toBe(80)
    expect(r.deltaPct).toBe(88) // round(70/80*100)
    expect(r.direction).toBe('up')
  })

  it('csökkenő trend → direction down', () => {
    const rows: RevenueRow[] = [
      { createdAt: d(2026, 5, 25), amount: 40 }, // current
      { createdAt: d(2026, 4, 15), amount: 100 }, // previous
    ]
    const r = rollingDelta(rows, now, 30)
    expect(r.current).toBe(40)
    expect(r.previous).toBe(100)
    expect(r.direction).toBe('down')
    expect(r.deltaPct).toBe(-60)
  })

  it('previous == 0 → deltaPct null, direction up ha van aktuális', () => {
    const rows: RevenueRow[] = [{ createdAt: d(2026, 5, 25), amount: 200 }]
    const r = rollingDelta(rows, now, 30)
    expect(r.previous).toBe(0)
    expect(r.deltaPct).toBeNull()
    expect(r.direction).toBe('up')
  })

  it('nincs adat → null delta, flat', () => {
    const r = rollingDelta([], now, 30)
    expect(r).toEqual({ current: 0, previous: 0, deltaPct: null, direction: 'flat' })
  })
})

describe('formatCompactHuf', () => {
  it('millió fölött M, ezer fölött e, alatta nyers', () => {
    expect(formatCompactHuf(1_250_000)).toBe('1,3 M')
    expect(formatCompactHuf(350_000)).toBe('350 e')
    expect(formatCompactHuf(999)).toBe('999')
    expect(formatCompactHuf(0)).toBe('0')
  })
})
