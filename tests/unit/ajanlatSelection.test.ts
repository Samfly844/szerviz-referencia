import { describe, it, expect } from 'vitest'
import { normalizeIndices, computeSelectedTotals, selectionStatus, tetelNetto, type AjanlatTetel } from '@/lib/ajanlatSelection'

const tetelek: AjanlatTetel[] = [
  { megnevezes: 'Fékbetét', mennyiseg: 2, egyseg: 'db', nettoAr: 5000, afaKulcs: 27 }, // 10 000
  { megnevezes: 'Olajcsere', mennyiseg: 1, egyseg: 'db', nettoAr: 12000, afaKulcs: 27 }, // 12 000
  { megnevezes: 'Munkadíj', mennyiseg: 3, egyseg: 'óra', nettoAr: 8000, afaKulcs: 27 }, // 24 000
]

describe('tetelNetto', () => {
  it('nettóAr * mennyiség', () => { expect(tetelNetto({ nettoAr: 5000, mennyiseg: 2 })).toBe(10000) })
})

describe('normalizeIndices', () => {
  it('érvényes indexeket rendez és deduplikál', () => {
    expect(normalizeIndices([2, 0, 0, 1], 3)).toEqual([0, 1, 2])
  })
  it('tartományon kívülieket eldob', () => {
    expect(normalizeIndices([-1, 0, 3, 5], 3)).toEqual([0])
  })
  it('nem egész / nem szám értékeket eldob', () => {
    expect(normalizeIndices([0.5, '1', null, 2], 3)).toEqual([2])
  })
  it('nem tömb esetén üres', () => {
    expect(normalizeIndices('nope', 3)).toEqual([])
    expect(normalizeIndices(undefined, 3)).toEqual([])
  })
})

describe('computeSelectedTotals', () => {
  it('összes tétel = teljes ajánlat', () => {
    const { netto, brutto } = computeSelectedTotals(tetelek, [0, 1, 2], 27)
    expect(netto).toBe(46000)
    expect(brutto).toBe(Math.round(46000 * 1.27)) // 58420
  })
  it('részhalmaz csak a kiválasztottakat számolja', () => {
    const { netto, brutto } = computeSelectedTotals(tetelek, [0, 2], 27)
    expect(netto).toBe(34000)
    expect(brutto).toBe(Math.round(34000 * 1.27)) // 43180
  })
  it('üres kiválasztás = 0', () => {
    expect(computeSelectedTotals(tetelek, [], 27)).toEqual({ netto: 0, brutto: 0 })
  })
  it('érvénytelen indexet figyelmen kívül hagy', () => {
    expect(computeSelectedTotals(tetelek, [99], 27)).toEqual({ netto: 0, brutto: 0 })
  })
})

describe('selectionStatus', () => {
  it('minden tétel → ELFOGADVA', () => { expect(selectionStatus(3, 3)).toBe('ELFOGADVA') })
  it('részhalmaz → RESZBEN_ELFOGADVA', () => { expect(selectionStatus(1, 3)).toBe('RESZBEN_ELFOGADVA') })
})
