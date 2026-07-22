import { describe, test, expect } from 'vitest'
// A route handler által ténylegesen használt sémát teszteljük (közös forrás, nincs drift)
import { PrintBodySchema } from '../../lib/munkalap/printSchema'

describe('PrintBodySchema', () => {
  test('valid body elfogadása sorokkal', () => {
    const result = PrintBodySchema.safeParse({
      sorszam: '001',
      rows: [{ megnevezes: 'Olajcsere', mennyiseg: '1 db', egysegar: '5 000 Ft', afa: '', osszeg: '5 000 Ft' }],
    })
    expect(result.success).toBe(true)
  })

  test('hiányzó sorszam esetén default üres string', () => {
    const result = PrintBodySchema.safeParse({ rows: [] })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.sorszam).toBe('')
  })

  test('100-nál több sor elutasítva', () => {
    const row = { megnevezes: 'x', mennyiseg: '1', egysegar: '1', afa: '', osszeg: '1' }
    const result = PrintBodySchema.safeParse({ rows: Array(101).fill(row) })
    expect(result.success).toBe(false)
  })

  test('rows mező hiánya esetén hiba', () => {
    const result = PrintBodySchema.safeParse({ sorszam: '001' })
    expect(result.success).toBe(false)
  })

  test('hiányos sor mező esetén hiba', () => {
    const result = PrintBodySchema.safeParse({
      rows: [{ megnevezes: 'Olajcsere' }],  // hiányzik: mennyiseg, egysegar, afa, osszeg
    })
    expect(result.success).toBe(false)
  })
})
