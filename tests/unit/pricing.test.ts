import { describe, test, expect } from 'vitest'
import {
  getPrice,
  getPlanLimits,
  addBillingInterval,
  formatHuf,
  getSetupFee,
  BASE_MONTHLY_PRICE,
  SETUP_FEE,
  PLAN_COMPARISON,
} from '../../lib/pricing'

describe('getPrice', () => {
  // Bruttó árak (27% ÁFA inclusive): Starter 25 000, Pro 55 000 Ft/hó. Enterprise egyedi (0).
  test('VIDEOCHECK monthly — nincs kedvezmény', () => {
    const p = getPrice('VIDEOCHECK', 'monthly')
    expect(p.baseMonthly).toBe(25000)
    expect(p.discountPct).toBe(0)
    expect(p.monthly).toBe(25000)
    expect(p.total).toBe(25000)
    expect(p.savings).toBe(0)
    expect(p.months).toBe(1)
  })

  test('PROFESSIONAL semiannual — 10% kedvezmény', () => {
    const p = getPrice('PROFESSIONAL', 'semiannual')
    // 55000 * 6 * 0.9 = 297000, roundTo(297000, 10) = 297000
    expect(p.baseMonthly).toBe(55000)
    expect(p.discountPct).toBe(10)
    expect(p.months).toBe(6)
    expect(p.total).toBe(297000)
    expect(p.monthly).toBe(Math.round(297000 / 6))   // 49500
    expect(p.savings).toBe(55000 * 6 - 297000)       // 33000
  })

  test('PROFESSIONAL annual — 20% kedvezmény', () => {
    const p = getPrice('PROFESSIONAL', 'annual')
    // 55000 * 12 * 0.8 = 528000
    expect(p.discountPct).toBe(20)
    expect(p.months).toBe(12)
    expect(p.total).toBe(528000)
    expect(p.savings).toBeGreaterThan(0)
  })

  test('total = monthly * months (kerekítési eltérés ≤ 1 Ft/hó)', () => {
    const p = getPrice('PROFESSIONAL', 'annual')
    expect(Math.abs(p.monthly * p.months - p.total)).toBeLessThanOrEqual(p.months)
  })

  test('savings = (base * months) − total', () => {
    const p = getPrice('PROFESSIONAL', 'semiannual')
    expect(p.savings).toBe(p.baseMonthly * p.months - p.total)
  })

  test('alapértelmezett interval = monthly', () => {
    const withDefault = getPrice('VIDEOCHECK')
    const withMonthly = getPrice('VIDEOCHECK', 'monthly')
    expect(withDefault).toEqual(withMonthly)
  })
})

describe('getPlanLimits', () => {
  test('TRIAL — 1 user, 40 videó/hó, 10 GB, no SMS, no AI', () => {
    const l = getPlanLimits('TRIAL')
    expect(l.users).toBe(1)
    expect(l.videosPerMonth).toBe(40)
    expect(l.storageGB).toBe(10)
    expect(l.locations).toBe(1)
    expect(l.smsIncluded).toBe(false)
    expect(l.aiEnabled).toBe(false)
  })

  test('VIDEOCHECK (Starter) — 2 user, 40 videó, 20 GB, 1 telephely', () => {
    const l = getPlanLimits('VIDEOCHECK')
    expect(l.users).toBe(2)
    expect(l.videosPerMonth).toBe(40)
    expect(l.storageGB).toBe(20)
    expect(l.locations).toBe(1)
    expect(l.smsIncluded).toBe(false)
  })

  test('PROFESSIONAL (Pro) — 10 user, 250 videó, 200 GB, 3 telephely, SMS', () => {
    const l = getPlanLimits('PROFESSIONAL')
    expect(l.users).toBe(10)
    expect(l.videosPerMonth).toBe(250)
    expect(l.storageGB).toBe(200)
    expect(l.locations).toBe(3)
    expect(l.smsIncluded).toBe(true)
    expect(l.aiEnabled).toBe(false)
  })

  test('PREMIUM (Enterprise) — korlátlan (null), SMS, AI', () => {
    const l = getPlanLimits('PREMIUM')
    expect(l.users).toBeNull()
    expect(l.videosPerMonth).toBeNull()
    expect(l.storageGB).toBeNull()
    expect(l.locations).toBeNull()
    expect(l.smsIncluded).toBe(true)
    expect(l.aiEnabled).toBe(true)
  })
})

describe('getSetupFee', () => {
  // Nincs külön belépési díj — a Starter maga a belépési szint, próbaidő alatt nincs terhelés.
  test('nincs belépési díj egyik csomagnál sem', () => {
    expect(getSetupFee('VIDEOCHECK')).toBe(SETUP_FEE.VIDEOCHECK)
    expect(getSetupFee('VIDEOCHECK')).toBe(0)
    expect(getSetupFee('PROFESSIONAL')).toBe(0)
    expect(getSetupFee('PREMIUM')).toBe(0)
  })
})

describe('addBillingInterval', () => {
  test('jan 15 + monthly = feb 15', () => {
    const result = addBillingInterval(new Date('2024-01-15T00:00:00Z'), 'monthly')
    expect(result.getUTCMonth()).toBe(1)   // február
    expect(result.getUTCDate()).toBe(15)
  })

  test('jan 31 + monthly → feb 29 (2024 szökőév, hónap-vége wrap)', () => {
    const result = addBillingInterval(new Date('2024-01-31T00:00:00Z'), 'monthly')
    expect(result.getUTCMonth()).toBe(1)   // február
    expect(result.getUTCDate()).toBe(29)   // szökőév
  })

  test('jan 31 + monthly → feb 28 (2023 nem szökőév)', () => {
    const result = addBillingInterval(new Date('2023-01-31T00:00:00Z'), 'monthly')
    expect(result.getUTCMonth()).toBe(1)
    expect(result.getUTCDate()).toBe(28)
  })

  test('jan 1 + semiannual = jul 1', () => {
    const result = addBillingInterval(new Date('2024-01-01T00:00:00Z'), 'semiannual')
    expect(result.getUTCMonth()).toBe(6)   // július
    expect(result.getUTCFullYear()).toBe(2024)
  })

  test('márc 15 + annual = 2025 márc 15', () => {
    const result = addBillingInterval(new Date('2024-03-15T00:00:00Z'), 'annual')
    expect(result.getUTCFullYear()).toBe(2025)
    expect(result.getUTCMonth()).toBe(2)
    expect(result.getUTCDate()).toBe(15)
  })
})

describe('formatHuf', () => {
  test('pozitív szám végén "Ft"', () => {
    expect(formatHuf(49000)).toMatch(/Ft$/)
  })

  test('tartalmazza a számjegyeket', () => {
    expect(formatHuf(49000)).toMatch(/49/)
    expect(formatHuf(119000)).toMatch(/119/)
  })
})

describe('BASE_MONTHLY_PRICE', () => {
  test('STARTER < PRO, ENTERPRISE egyedi (0)', () => {
    expect(BASE_MONTHLY_PRICE.VIDEOCHECK).toBeLessThan(BASE_MONTHLY_PRICE.PROFESSIONAL)
    expect(BASE_MONTHLY_PRICE.PREMIUM).toBe(0) // egyedi áras, kapcsolatfelvétel
  })
})

describe('PLAN_COMPARISON', () => {
  const rows = PLAN_COMPARISON.flatMap(g => g.rows)

  test('legalább 3 csoport és minden csoportnak van címe + sorai', () => {
    expect(PLAN_COMPARISON.length).toBeGreaterThanOrEqual(3)
    for (const g of PLAN_COMPARISON) {
      expect(g.title.trim().length).toBeGreaterThan(0)
      expect(g.rows.length).toBeGreaterThan(0)
    }
  })

  test('minden sornak van nem-üres címkéje', () => {
    for (const r of rows) expect(r.label.trim().length).toBeGreaterThan(0)
  })

  test('monoton tagság: starter→pro→enterprise', () => {
    for (const r of rows) {
      if (r.starter) {
        expect(r.pro).toBe(true)
        expect(r.enterprise).toBe(true)
      }
      if (r.pro) expect(r.enterprise).toBe(true)
    }
  })

  test('van legalább egy „Hamarosan" (soon) sor', () => {
    expect(rows.some(r => r.soon === true)).toBe(true)
  })

  test('minden soon sor legalább egy csomagban elérhető', () => {
    for (const r of rows) {
      if (r.soon) expect(r.starter || r.pro || r.enterprise).toBe(true)
    }
  })
})
