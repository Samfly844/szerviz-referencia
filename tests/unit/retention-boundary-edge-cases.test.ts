// Mélyebb, tests/unit/retention.test.ts-ben MÉG NEM fedett határeset-katalógus a lib/retention.ts
// pure függvényeire. Cél: pontosan a lejárati napon lévő felvétel (off-by-one védelem) +
// negatív/nulla retenciós érték + üres bemenet.
//
// Determinisztikus: mindenhol fix `now`/`cutoff` Date, nincs élő óra — nincs flaky-kockázat.

import { describe, test, expect } from 'vitest'
import {
  FELVETEL_RETENTION_MIN_DAYS,
  effectiveRetentionDays,
  retentionCutoffDate,
  groupCustomRetentionUsers,
  isPurgeEligible,
} from '../../lib/retention'

describe('isPurgeEligible — pontos határnap (off-by-one védelem)', () => {
  const now = new Date('2026-07-12T00:00:00.000Z')
  const days = 100
  const cutoff = retentionCutoffDate(days, now)

  test('createdAt PONTOSAN a cutoff pillanatában → jogosult a törlésre (<=, nem <)', () => {
    // Ha valaki a jövőben `<=`-t `<`-re cserélné isPurgeEligible-ben, ez a teszt elbukna:
    // a pontosan a lejárati napon lévő felvétel tévesen "még nem jogosult"-ként jelenne meg.
    expect(isPurgeEligible({ createdAt: cutoff, statusz: 'szamlazott' }, cutoff)).toBe(true)
  })

  test('createdAt 1 ms-cel a cutoff UTÁN → MÉG nem jogosult törlésre', () => {
    // Fordított regresszió: ha valaki `<=`-t `<`-re *vagy* rosszabb, mindig true-ra cserélné,
    // ez a teszt elkapja, hogy egy még nem lejárt felvétel véletlenül törölhetővé válik.
    const oneMsAfter = new Date(cutoff.getTime() + 1)
    expect(isPurgeEligible({ createdAt: oneMsAfter, statusz: 'szamlazott' }, cutoff)).toBe(false)
  })

  test('createdAt 1 ms-cel a cutoff ELŐTT → jogosult törlésre', () => {
    const oneMsBefore = new Date(cutoff.getTime() - 1)
    expect(isPurgeEligible({ createdAt: oneMsBefore, statusz: 'szamlazott' }, cutoff)).toBe(true)
  })
})

describe('effectiveRetentionDays — nulla és negatív bemenet', () => {
  test('0 nap (falsy, de NEM null/undefined) → a minimumra clampelve, NEM 0 vagy alapértelmezett', () => {
    // Kockázat: ha a kód `if (!felvetelRetentionDays)` mintát használna `== null` helyett,
    // a 0 tévesen "nincs beállítva"-ként az 5 éves alapértelmezettre esne — ez a teszt elkapja.
    expect(effectiveRetentionDays(0)).toBe(FELVETEL_RETENTION_MIN_DAYS)
  })

  test('negatív érték → a minimumra clampelve (védelem véletlen/hibás negatív DB-érték ellen)', () => {
    expect(effectiveRetentionDays(-1)).toBe(FELVETEL_RETENTION_MIN_DAYS)
    expect(effectiveRetentionDays(-999999)).toBe(FELVETEL_RETENTION_MIN_DAYS)
  })
})

describe('groupCustomRetentionUsers — üres bemenet', () => {
  test('üres user-lista → üres csoport-lista (nem dob hibát, nem ad vissza fantom-csoportot)', () => {
    expect(groupCustomRetentionUsers([], new Date('2026-07-12'))).toEqual([])
  })
})
