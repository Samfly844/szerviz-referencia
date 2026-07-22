import { describe, it, expect, beforeEach, vi } from 'vitest'
import { grossToNet, felvetelToInitialData, type PrefillFelvetel } from '@/lib/felvetelToAjanlat'

const mocks = vi.hoisted(() => ({ felvetelFindFirst: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ default: { felvetel: { findFirst: mocks.felvetelFindFirst } } }))

const base: PrefillFelvetel = {
  ugyfelNev: 'Teszt Elek', ugyfelEmail: 'elek@x.hu', ugyfelTelefon: '+36301234567',
  rendszam: 'ABC-123', ajanlat: null, alkatreszek: [],
}

describe('grossToNet', () => {
  it('27%-ot bont vissza, egészre kerekít', () => {
    expect(grossToNet(12700)).toBe(10000) // 12700 / 1.27
    expect(grossToNet(1270)).toBe(1000)
  })
  it('0 / negatív / nem-szám → 0', () => {
    expect(grossToNet(0)).toBe(0)
    expect(grossToNet(-500)).toBe(0)
    expect(grossToNet(NaN)).toBe(0)
  })
  it('körbe-oda: a nettóra visszarakott ÁFA = eredeti bruttó (tiszta többszörösnél)', () => {
    expect(Math.round(grossToNet(12700) * 1.27)).toBe(12700)
  })
})

describe('felvetelToInitialData', () => {
  it('alkatrészekből tételeket képez, bruttó→nettó konverzióval', () => {
    const out = felvetelToInitialData({
      ...base,
      alkatreszek: [
        { mennyiseg: 2, egysegarar: 12700, alkatresz: { nev: 'Fékbetét', egyseg: 'db' } },
        { mennyiseg: 1, egysegarar: 6350, alkatresz: { nev: 'Olajszűrő', egyseg: 'db' } },
      ],
    })
    expect(out.ugyfelNev).toBe('Teszt Elek')
    expect(out.rendszam).toBe('ABC-123')
    expect(out.afaKulcs).toBe(27)
    expect(out.tetelek).toEqual([
      { megnevezes: 'Fékbetét', mennyiseg: 2, egyseg: 'db', nettoAr: 10000, afaKulcs: 27 },
      { megnevezes: 'Olajszűrő', mennyiseg: 1, egyseg: 'db', nettoAr: 5000, afaKulcs: 27 },
    ])
  })

  it('alkatrész híján a legacy gyors-ajánlatot egyetlen tételként hozza', () => {
    const out = felvetelToInitialData({
      ...base,
      ajanlat: JSON.stringify({ osszeg: 12700, leiras: 'Nagy szerviz' }),
    })
    expect(out.tetelek).toEqual([
      { megnevezes: 'Nagy szerviz', mennyiseg: 1, egyseg: 'db', nettoAr: 10000, afaKulcs: 27 },
    ])
  })

  it('se alkatrész, se legacy ajánlat → üres tételsor', () => {
    expect(felvetelToInitialData(base).tetelek).toEqual([])
  })

  it('hibás legacy JSON nem dob, üres tételsort ad', () => {
    expect(felvetelToInitialData({ ...base, ajanlat: '{nem json' }).tetelek).toEqual([])
  })

  it('null ügyfél-mezők üres stringgé alakulnak', () => {
    const out = felvetelToInitialData({ ...base, ugyfelNev: null, ugyfelEmail: null, ugyfelTelefon: null })
    expect(out.ugyfelNev).toBe('')
    expect(out.ugyfelEmail).toBe('')
    expect(out.ugyfelTelefon).toBe('')
  })

  it('null alkatrész-referencia esetén üres megnevezés + db egység', () => {
    const out = felvetelToInitialData({
      ...base,
      alkatreszek: [
        { mennyiseg: 1, egysegarar: 12700, alkatresz: null },
      ],
    })
    expect(out.tetelek).toEqual([
      { megnevezes: '', mennyiseg: 1, egyseg: 'db', nettoAr: 10000, afaKulcs: 27 },
    ])
  })
})

import { getAjanlatPrefill } from '@/lib/felvetelToAjanlat'

describe('getAjanlatPrefill', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a felvételt a userId-re szűrve kéri le (tenant-izoláció)', async () => {
    mocks.felvetelFindFirst.mockResolvedValue({
      ugyfelNev: 'Teszt Elek', ugyfelEmail: null, ugyfelTelefon: null,
      rendszam: 'ABC-123', ajanlat: null, alkatreszek: [],
    })
    await getAjanlatPrefill('felv1', 'user1')
    expect(mocks.felvetelFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'felv1', userId: 'user1' } })
    )
  })

  it('null-t ad, ha a felvétel nem található (idegen tenant / nem létező)', async () => {
    mocks.felvetelFindFirst.mockResolvedValue(null)
    expect(await getAjanlatPrefill('felv1', 'user1')).toBeNull()
  })

  it('initialData-t épít a betöltött felvételből', async () => {
    mocks.felvetelFindFirst.mockResolvedValue({
      ugyfelNev: 'Teszt Elek', ugyfelEmail: null, ugyfelTelefon: null,
      rendszam: 'ABC-123', ajanlat: null,
      alkatreszek: [{ mennyiseg: 1, egysegarar: 12700, alkatresz: { nev: 'Fékbetét', egyseg: 'db' } }],
    })
    const out = await getAjanlatPrefill('felv1', 'user1')
    expect(out?.tetelek[0]).toEqual({ megnevezes: 'Fékbetét', mennyiseg: 1, egyseg: 'db', nettoAr: 10000, afaKulcs: 27 })
  })
})
