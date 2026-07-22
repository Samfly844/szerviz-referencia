import { describe, test, expect } from 'vitest'
import {
  FELVETEL_RETENTION_DEFAULT_DAYS,
  FELVETEL_RETENTION_MIN_DAYS,
  FELVETEL_RETENTION_MAX_DAYS,
  effectiveRetentionDays,
  retentionCutoffDate,
  retentionDaysToApproxYears,
  groupCustomRetentionUsers,
  isPurgeEligible,
} from '../../lib/retention'

describe('effectiveRetentionDays', () => {
  test('null/undefined → az 5 éves (1825 napos) alapértelmezett', () => {
    expect(effectiveRetentionDays(null)).toBe(FELVETEL_RETENTION_DEFAULT_DAYS)
    expect(effectiveRetentionDays(undefined)).toBe(FELVETEL_RETENTION_DEFAULT_DAYS)
    expect(FELVETEL_RETENTION_DEFAULT_DAYS).toBe(1825) // bitre azonos a korábbi FIVE_YEARS_MS-sel
  })

  test('a sávon belüli egyedi érték változatlanul érvényes', () => {
    expect(effectiveRetentionDays(365)).toBe(365)
  })

  test('a minimumnál kisebb érték a minimumra clampelve (defenzív korlát)', () => {
    expect(effectiveRetentionDays(1)).toBe(FELVETEL_RETENTION_MIN_DAYS)
  })

  test('a maximumnál nagyobb érték a maximumra clampelve (defenzív korlát)', () => {
    expect(effectiveRetentionDays(999999)).toBe(FELVETEL_RETENTION_MAX_DAYS)
  })
})

describe('retentionCutoffDate', () => {
  test('a megadott napokkal korábbi dátumot ad vissza', () => {
    const now = new Date('2026-07-12T00:00:00.000Z')
    const cutoff = retentionCutoffDate(30, now)
    expect(cutoff.toISOString()).toBe('2026-06-12T00:00:00.000Z')
  })
})

describe('retentionDaysToApproxYears', () => {
  test('1825 nap ≈ 5 év', () => {
    expect(retentionDaysToApproxYears(1825)).toBe(5)
  })
})

describe('groupCustomRetentionUsers', () => {
  const now = new Date('2026-07-12T00:00:00.000Z')

  test('a null-retenciós usereket kihagyja (azokat a hívó globálisan kezeli)', () => {
    const groups = groupCustomRetentionUsers([
      { id: 'u1', felvetelRetentionDays: null },
    ], now)
    expect(groups).toEqual([])
  })

  test('azonos napértékű usereket egy csoportba von (N+1-mentes)', () => {
    const groups = groupCustomRetentionUsers([
      { id: 'u1', felvetelRetentionDays: 60 },
      { id: 'u2', felvetelRetentionDays: 60 },
      { id: 'u3', felvetelRetentionDays: 90 },
    ], now)
    expect(groups).toHaveLength(2)
    const g60 = groups.find(g => g.days === 60)!
    const g90 = groups.find(g => g.days === 90)!
    expect(g60.userIds.sort()).toEqual(['u1', 'u2'])
    expect(g90.userIds).toEqual(['u3'])
    expect(g60.cutoff.getTime()).toBe(retentionCutoffDate(60, now).getTime())
  })

  test('a sávon kívüli egyedi érték clampelve kerül csoportosításra', () => {
    const groups = groupCustomRetentionUsers([{ id: 'u1', felvetelRetentionDays: 5 }], now)
    expect(groups[0].days).toBe(FELVETEL_RETENTION_MIN_DAYS)
  })
})

describe('isPurgeEligible', () => {
  const cutoff = new Date('2026-01-01T00:00:00.000Z')

  test('lezárt státusz (szamlazott) + lejárt idő → törölhető', () => {
    expect(isPurgeEligible({ createdAt: new Date('2025-01-01'), statusz: 'szamlazott' }, cutoff)).toBe(true)
  })

  test('lezárt státusz (elutasitva) + lejárt idő → törölhető', () => {
    expect(isPurgeEligible({ createdAt: new Date('2025-01-01'), statusz: 'elutasitva' }, cutoff)).toBe(true)
  })

  test('élő (nyitott) munkalap SOSEM törölhető, még lejárt idő esetén sem', () => {
    expect(isPurgeEligible({ createdAt: new Date('2025-01-01'), statusz: 'javitas' }, cutoff)).toBe(false)
    expect(isPurgeEligible({ createdAt: new Date('2025-01-01'), statusz: 'atveheto' }, cutoff)).toBe(false)
    expect(isPurgeEligible({ createdAt: new Date('2025-01-01'), statusz: 'uj' }, cutoff)).toBe(false)
  })

  test('lezárt státusz, de még nem járt le a retenciós idő → nem törölhető', () => {
    expect(isPurgeEligible({ createdAt: new Date('2026-06-01'), statusz: 'szamlazott' }, cutoff)).toBe(false)
  })
})
