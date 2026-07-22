import { describe, test, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindMany: vi.fn(),
  userGroupBy: vi.fn(),
  felvGroupBy: vi.fn(),
  felvCount: vi.fn(),
  felvFindMany: vi.fn(),
  apptGroupBy: vi.fn(),
  apptCount: vi.fn(),
  apptFindMany: vi.fn(),
  szamlaGroupBy: vi.fn(),
  szamlaAggregate: vi.fn(),
  szamlaFindMany: vi.fn(),
  getOrgLocations: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: mocks.userFindUnique, findMany: mocks.userFindMany, groupBy: mocks.userGroupBy },
    felvetel: { groupBy: mocks.felvGroupBy, count: mocks.felvCount, findMany: mocks.felvFindMany },
    appointment: { groupBy: mocks.apptGroupBy, count: mocks.apptCount, findMany: mocks.apptFindMany },
    szamla: { groupBy: mocks.szamlaGroupBy, aggregate: mocks.szamlaAggregate, findMany: mocks.szamlaFindMany },
  },
}))
vi.mock('@/lib/partnerAdmin', () => ({ getOrgLocations: mocks.getOrgLocations }))
vi.mock('@/lib/rbac', () => ({ roleLabel: (r: string) => r }))

beforeEach(() => { vi.clearAllMocks() })

import { resolveRange, getOrgScope, getOrgSummary, getLocationDetail } from '../../lib/orgReports'

describe('resolveRange', () => {
  test('alap (nincs param) → last_30d, 30 napos ablak, van trend', () => {
    const r = resolveRange({})
    expect(r.key).toBe('last_30d')
    expect(r.from).toBeInstanceOf(Date)
    expect(r.hasTrend).toBe(true)
    const days = Math.round((r.to.getTime() - r.from!.getTime()) / 86_400_000)
    expect(days).toBe(30)
    // prev ablak azonos hosszú, közvetlenül a from előtt
    expect(r.prevTo!.getTime()).toBe(r.from!.getTime())
    const prevDays = Math.round((r.prevTo!.getTime() - r.prevFrom!.getTime()) / 86_400_000)
    expect(prevDays).toBe(30)
  })

  test('all → nincs alsó határ, nincs trend', () => {
    const r = resolveRange({ range: 'all' })
    expect(r.key).toBe('all')
    expect(r.from).toBeNull()
    expect(r.hasTrend).toBe(false)
    expect(r.prevFrom).toBeNull()
  })

  test('custom érvényes → a megadott ablak', () => {
    const r = resolveRange({ range: 'custom', from: '2026-01-01', to: '2026-01-31' })
    expect(r.key).toBe('custom')
    expect(r.from!.toISOString().slice(0, 10)).toBe('2026-01-01')
    expect(r.hasTrend).toBe(true)
  })

  test('custom érvénytelen (from>to) → fallback last_30d', () => {
    const r = resolveRange({ range: 'custom', from: '2026-02-01', to: '2026-01-01' })
    expect(r.key).toBe('last_30d')
  })

  test('ismeretlen range → fallback last_30d', () => {
    expect(resolveRange({ range: 'parsli' }).key).toBe('last_30d')
  })

  test('this_month → from = az UTC hónap első napja, van trend', () => {
    const r = resolveRange({ range: 'this_month' })
    expect(r.key).toBe('this_month')
    expect(r.from!.getUTCDate()).toBe(1)
    expect(r.from!.getUTCHours()).toBe(0)
    expect(r.hasTrend).toBe(true)
  })

  test('last_90d → 90 napos ablak, van trend', () => {
    const r = resolveRange({ range: 'last_90d' })
    expect(r.key).toBe('last_90d')
    const days = Math.round((r.to.getTime() - r.from!.getTime()) / 86_400_000)
    expect(days).toBe(90)
    expect(r.hasTrend).toBe(true)
  })

  test('this_year → from = jan 1 (UTC), van trend', () => {
    const r = resolveRange({ range: 'this_year' })
    expect(r.key).toBe('this_year')
    expect(r.from!.getUTCMonth()).toBe(0)
    expect(r.from!.getUTCDate()).toBe(1)
    expect(r.hasTrend).toBe(true)
  })

  test('custom: to a from előtti napra (nulla-hosszú) → fallback last_30d', () => {
    const r = resolveRange({ range: 'custom', from: '2026-06-20', to: '2026-06-19' })
    expect(r.key).toBe('last_30d')
  })
})

describe('getOrgScope', () => {
  test('head (isHead:true) + telephelyek', async () => {
    mocks.userFindUnique.mockResolvedValue({ id: 'head', email: 'h@x.hu', name: 'Fej', company: 'Fej Kft', deactivatedAt: null })
    mocks.getOrgLocations.mockResolvedValue([
      { id: 'loc1', email: 'l1@x.hu', name: 'L1', company: 'L1 Kft', createdAt: new Date(), deactivatedAt: null },
    ])
    const scope = await getOrgScope('head')
    expect(scope).toHaveLength(2)
    expect(scope[0]).toMatchObject({ id: 'head', isHead: true })
    expect(scope[1]).toMatchObject({ id: 'loc1', isHead: false })
  })

  test('üres szervezet → csak a head', async () => {
    mocks.userFindUnique.mockResolvedValue({ id: 'head', email: 'h@x.hu', name: null, company: null, deactivatedAt: null })
    mocks.getOrgLocations.mockResolvedValue([])
    const scope = await getOrgScope('head')
    expect(scope).toHaveLength(1)
    expect(scope[0].isHead).toBe(true)
  })
})

describe('getOrgSummary', () => {
  function stubScope() {
    mocks.userFindUnique.mockResolvedValue({ id: 'head', email: 'h@x.hu', name: 'Fej', company: 'Fej Kft', deactivatedAt: null })
    mocks.getOrgLocations.mockResolvedValue([
      { id: 'loc1', email: 'l1@x.hu', name: 'L1', company: 'L1 Kft', createdAt: new Date(), deactivatedAt: null },
    ])
  }

  test('sorok + totals + árbevétel csak KIALLITVA/FIZETVE', async () => {
    stubScope()
    mocks.felvGroupBy.mockResolvedValue([{ userId: 'head', _count: { id: 5 } }, { userId: 'loc1', _count: { id: 3 } }])
    mocks.apptGroupBy.mockResolvedValue([{ userId: 'head', _count: { id: 2 } }])
    mocks.userGroupBy.mockResolvedValue([{ workshopId: 'loc1', _count: { id: 4 } }])
    mocks.szamlaGroupBy.mockResolvedValue([{ userId: 'head', _sum: { bruttoOsszeg: 100000 } }])

    const r = resolveRange({ range: 'all' }) // all → nincs trend, egy aggregáció-kör
    const out = await getOrgSummary('head', r)
    expect(out.rows).toHaveLength(2)
    expect(out.totals).toEqual({ felv: 8, appt: 2, staff: 4, revenue: 100000 })
    expect(out.trend).toBeNull()
    // a revenue groupBy where statusz IN (KIALLITVA, FIZETVE)
    expect(mocks.szamlaGroupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ statusz: { in: ['KIALLITVA', 'FIZETVE'] } }),
    }))
  })

  test('trend: aktuális vs előző időszak %-ban', async () => {
    stubScope()
    // 1. hívás = aktuális ablak, 2. hívás = előző ablak (mockResolvedValueOnce sorrend)
    mocks.felvGroupBy
      .mockResolvedValueOnce([{ userId: 'head', _count: { id: 12 } }])
      .mockResolvedValueOnce([{ userId: 'head', _count: { id: 10 } }])
    mocks.apptGroupBy.mockResolvedValue([])
    mocks.userGroupBy.mockResolvedValue([])
    mocks.szamlaGroupBy.mockResolvedValue([])

    const r = resolveRange({ range: 'last_30d' })
    const out = await getOrgSummary('head', r)
    expect(out.trend).not.toBeNull()
    expect(out.trend!.felv).toBe(20) // (12-10)/10 = +20%
    expect(out.trend!.appt).toBeNull()
    expect(out.trend!.revenue).toBeNull()
  })
})

describe('getLocationDetail', () => {
  function stubScope() {
    mocks.userFindUnique.mockResolvedValue({ id: 'head', email: 'h@x.hu', name: 'Fej', company: 'Fej Kft', deactivatedAt: null })
    mocks.getOrgLocations.mockResolvedValue([
      { id: 'loc1', email: 'l1@x.hu', name: 'L1', company: 'L1 Kft', createdAt: new Date(), deactivatedAt: null },
    ])
  }

  test('idegen locationId → null (IDOR)', async () => {
    stubScope()
    const r = resolveRange({ range: 'all' })
    const out = await getLocationDetail('head', 'mas-szerviz', r)
    expect(out).toBeNull()
    expect(mocks.felvCount).not.toHaveBeenCalled()
  })

  test('saját telephely → konverzió-arányok + recent merge', async () => {
    stubScope()
    mocks.felvCount.mockResolvedValue(10)
    mocks.apptCount.mockResolvedValue(4)
    mocks.szamlaAggregate.mockResolvedValue({ _sum: { bruttoOsszeg: 50000 }, _count: { id: 2 } })
    mocks.userFindMany.mockResolvedValue([{ name: 'Szabó', role: 'MECHANIC', deactivatedAt: null }])
    mocks.felvGroupBy.mockResolvedValue([
      { statusz: 'uj', _count: { id: 4 } },
      { statusz: 'kikulve', _count: { id: 2 } },
      { statusz: 'elfogadva', _count: { id: 3 } },
      { statusz: 'elutasitva', _count: { id: 1 } },
    ])
    mocks.felvFindMany.mockResolvedValue([{ rendszam: 'ABC123', ugyfelNev: 'Kiss', statusz: 'uj', createdAt: new Date('2026-06-10') }])
    mocks.apptFindMany.mockResolvedValue([{ ugyfelNev: 'Nagy', rendszam: 'XYZ', statusz: 'foglalt', datum: new Date('2026-06-20') }])
    mocks.szamlaFindMany.mockResolvedValue([{ ugyfelNev: 'Tóth', bruttoOsszeg: 30000, statusz: 'FIZETVE', createdAt: new Date('2026-06-15') }])

    const r = resolveRange({ range: 'all' })
    const out = await getLocationDetail('head', 'loc1', r)
    expect(out).not.toBeNull()
    expect(out!.kpis).toMatchObject({ felv: 10, appt: 4, revenue: 50000, staff: 1 })
    // elfogadasiArany = elfogadva/(elfogadva+elutasitva) = 3/4 = 75
    expect(out!.conversion.elfogadasiArany).toBe(75)
    // ajanlatSzamlaArany = szamlaCount(2) / (kikulve+elfogadva+elutasitva=6) = 33
    expect(out!.conversion.ajanlatSzamlaArany).toBe(33)
    // kikuldesArany = (kikulve+elfogadva+elutasitva)/osszes = 6/10 = 60
    expect(out!.conversion.kikuldesArany).toBe(60)
    // recent: 3 esemény, idő szerint csökkenő → appt(06-20) elöl
    expect(out!.recent).toHaveLength(3)
    expect(out!.recent[0].type).toBe('appointment')
  })
})
