// Mélyebb edge-case katalógus a app/api/cron/cleanup/route.ts retenciós purge-ágára —
// a tests/unit/cron-cleanup-retention.test.ts-ben MÁR lefedett alapeseteken (tenant-eltérés,
// élő munka védelme) TÚLMUTATÓ, kritikusabb kockázatokra fókuszálva:
//
//   1. Tenant-izoláció MÉLYEBBEN: hosszabb egyedi retenciójú workshop NEM eshet áldozatul a
//      globális "alapértelmezett" lekérdezésnek (a `notIn: customUserIds` kizárás tesztje).
//   2. TOCTOU race: a findMany-jelölt, de a deleteMany pillanatában már nem egyező rekord
//      NEM okoz R2-törlést/audit-ot, és NEM számít hibának.
//   3. R2/DB konzisztencia: ha az R2-törlés a DB-törlés UTÁN hasal el, a DB-törlés a mérvadó
//      (audit lefut, számít töröltként) — az árva R2-fájl tudatosan elfogadott kompromisszum.
//   4. Egy jelölt kivétele (deleteMany reject) NEM állítja meg a batch többi elemének törlését.
//   5. Batch: sok (50) felvétel, vegyes jogosultsággal, több workshopon át — pontos számolás.
//   6. 3+ workshop egyidejűleg, egymástól eltérő egyedi retencióval egy purge-futáson belül.

import { vi, describe, test, expect, beforeEach } from 'vitest'

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000)
}

interface FakeFelvetel {
  id: string
  userId: string
  fajlok: string | null
  createdAt: Date
  statusz: string
}
interface FakeCustomUser { id: string; felvetelRetentionDays: number }

let FAKE_FELVETELEK: FakeFelvetel[] = []
let FAKE_CUSTOM_USERS: FakeCustomUser[] = []

const mocks = vi.hoisted(() => ({
  requireCronSecret: vi.fn(() => null),
  tryAcquireCronLock: vi.fn(() => Promise.resolve(true)),
  releaseCronLock: vi.fn(() => Promise.resolve()),
  audit: vi.fn((_params?: unknown) => Promise.resolve()),
  r2Send: vi.fn((_cmd?: unknown) => Promise.resolve({})),
  subFindMany: vi.fn(() => Promise.resolve([])),
  userFindMany: vi.fn(),
  felvFindMany: vi.fn(),
  felvDeleteMany: vi.fn(),
  autoDeleteMany: vi.fn(() => Promise.resolve({ count: 0 })),
  subUpdate: vi.fn(() => Promise.resolve({})),
  loggerError: vi.fn(),
}))

vi.mock('@/lib/cronAuth', () => ({ requireCronSecret: mocks.requireCronSecret }))
vi.mock('@/lib/cronLock', () => ({ tryAcquireCronLock: mocks.tryAcquireCronLock, releaseCronLock: mocks.releaseCronLock }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/r2', () => ({ r2: { send: mocks.r2Send }, R2_BUCKET: 'test-bucket' }))
vi.mock('@/lib/observability/logger', () => ({ logger: { info: vi.fn(), error: mocks.loggerError, warn: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({
  default: {
    subscription: { findMany: mocks.subFindMany, update: mocks.subUpdate },
    user: { findMany: mocks.userFindMany },
    felvetel: { findMany: mocks.felvFindMany, deleteMany: mocks.felvDeleteMany },
    auto: { deleteMany: mocks.autoDeleteMany },
  },
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/cron/cleanup/route'

interface JsonResult { _json: Record<string, unknown>; _status: number }
const asJson = (r: unknown) => r as JsonResult

interface FindManyWhere { userId?: { in?: string[]; notIn?: string[] }; createdAt?: { lte: Date }; statusz?: { in: string[] } }
interface DeleteManyWhere { id?: string; createdAt?: { lte: Date }; statusz?: { in: string[] } }

beforeEach(() => {
  vi.clearAllMocks()
  FAKE_FELVETELEK = []
  FAKE_CUSTOM_USERS = []

  mocks.userFindMany.mockImplementation(() => Promise.resolve(FAKE_CUSTOM_USERS.map(u => ({ ...u }))))

  mocks.felvFindMany.mockImplementation(({ where }: { where: FindManyWhere }) => {
    let rows = FAKE_FELVETELEK
    if (where.userId?.in) rows = rows.filter(r => where.userId!.in!.includes(r.userId))
    if (where.userId?.notIn) rows = rows.filter(r => !where.userId!.notIn!.includes(r.userId))
    if (where.createdAt?.lte) rows = rows.filter(r => r.createdAt.getTime() <= where.createdAt!.lte.getTime())
    if (where.statusz?.in) rows = rows.filter(r => where.statusz!.in.includes(r.statusz))
    return Promise.resolve(rows.map(r => ({ ...r })))
  })

  // Alapértelmezett deleteMany-viselkedés: az összes where-feltételt (id + createdAt.lte + statusz.in)
  // ÚJRA leellenőrzi a "friss" adaton — pontosan úgy, ahogy a valódi Prisma atomi feltételes törlés tenné.
  mocks.felvDeleteMany.mockImplementation(({ where }: { where: DeleteManyWhere }) => {
    if (where.id) {
      const idx = FAKE_FELVETELEK.findIndex(r =>
        r.id === where.id &&
        r.createdAt.getTime() <= where.createdAt!.lte.getTime() &&
        where.statusz!.in.includes(r.statusz),
      )
      if (idx >= 0) {
        FAKE_FELVETELEK.splice(idx, 1)
        return Promise.resolve({ count: 1 })
      }
      return Promise.resolve({ count: 0 })
    }
    return Promise.resolve({ count: 0 })
  })
})

test('1) hosszabb egyedi retenciójú workshop NEM eshet áldozatul a globális alapértelmezett lekérdezésnek (notIn kizárás)', async () => {
  // owner-longRetention 10 évet (3650 nap) állított be — HOSSZABB, mint az 5 éves (1825 napos) alapértelmezett.
  FAKE_CUSTOM_USERS = [{ id: 'owner-longRetention', felvetelRetentionDays: 3650 }]
  FAKE_FELVETELEK = [
    // 2000 napos: túl van az 1825 napos ALAPÉRTELMEZETTEN, de a SAJÁT (3650 napos) retencióján belül van.
    // Ha a route.ts-ből eltűnne a `notIn: customUserIds` szűrés a default lekérdezésből, ez a rekord
    // tévesen bekerülne a default-candidates listába és 1650 nappal korábban törlődne a beállítottnál.
    { id: 'f-long', userId: 'owner-longRetention', fajlok: null, createdAt: daysAgo(2000), statusz: 'szamlazott' },
    // kontroll: ugyanennyi idős, de nincs egyedi beállítása → a default szerint MÁR törölhető.
    { id: 'f-default', userId: 'owner-default', fajlok: null, createdAt: daysAgo(2000), statusz: 'szamlazott' },
  ]

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(1)
  expect(FAKE_FELVETELEK.some(f => f.id === 'f-long')).toBe(true) // a hosszabb-retenciójúé érintetlen maradt
  expect(FAKE_FELVETELEK.some(f => f.id === 'f-default')).toBe(false) // a default-os törlődött
})

test('2) TOCTOU race: ha a deleteMany 0-t ad vissza, NEM fut R2-törlés/audit, és NEM számít hibának', async () => {
  FAKE_FELVETELEK = [
    { id: 'f-race', userId: 'owner-X', fajlok: JSON.stringify([{ public_id: 'uploads/owner-X/z.jpg' }]), createdAt: daysAgo(2000), statusz: 'szamlazott' },
  ]
  // A findMany még jelöltként adja vissza, de a deleteMany pillanatában (szimulálva) már nem egyezik
  // — pl. mert időközben valaki visszaállította a munkát aktívra (race).
  mocks.felvDeleteMany.mockImplementation(() => Promise.resolve({ count: 0 }))

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(0)
  expect(res._json.expiredErrors).toBe(0)
  expect(mocks.r2Send).not.toHaveBeenCalled()
  expect(mocks.audit).not.toHaveBeenCalled()
})

test('3) ha az R2-törlés a DB-törlés UTÁN hasal el, a DB-törlés a mérvadó: audit lefut, számít töröltként', async () => {
  FAKE_FELVETELEK = [
    { id: 'f-r2fail', userId: 'owner-X', fajlok: JSON.stringify([{ public_id: 'uploads/owner-X/z.jpg' }]), createdAt: daysAgo(2000), statusz: 'szamlazott' },
  ]
  mocks.r2Send.mockImplementation(() => Promise.reject(new Error('R2 unavailable')))

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(1)
  expect(res._json.expiredErrors).toBe(0)
  expect(FAKE_FELVETELEK).toHaveLength(0) // a DB-rekord ténylegesen eltűnt
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entityId: 'f-r2fail', action: 'DELETE' }))
  expect(mocks.loggerError).toHaveBeenCalledWith('cron.cleanup.retention_r2_error', expect.objectContaining({ felvetelId: 'f-r2fail' }))
})

test('4) egy jelölt törlésének kivétele NEM állítja meg a batch többi elemének törlését', async () => {
  FAKE_FELVETELEK = [
    { id: 'f-bad', userId: 'owner-X', fajlok: null, createdAt: daysAgo(2000), statusz: 'szamlazott' },
    { id: 'f-ok', userId: 'owner-Y', fajlok: null, createdAt: daysAgo(2000), statusz: 'szamlazott' },
  ]
  mocks.felvDeleteMany.mockImplementation(({ where }: { where: DeleteManyWhere }) => {
    if (where.id === 'f-bad') return Promise.reject(new Error('DB elérhetetlen'))
    const idx = FAKE_FELVETELEK.findIndex(r => r.id === where.id)
    if (idx >= 0) { FAKE_FELVETELEK.splice(idx, 1); return Promise.resolve({ count: 1 }) }
    return Promise.resolve({ count: 0 })
  })

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(1) // f-ok törölve
  expect(res._json.expiredErrors).toBe(1) // f-bad hibaként számolva
  expect(FAKE_FELVETELEK.map(f => f.id)).toEqual(['f-bad']) // f-bad NEM törlődött tévesen
})

test('5) batch: sok (50) felvétel vegyes jogosultsággal, több workshopon át — pontos számolás', async () => {
  const owners = ['w1', 'w2', 'w3', 'w4', 'w5']
  let expectedDeleted = 0
  FAKE_FELVETELEK = []
  for (const owner of owners) {
    for (let i = 0; i < 10; i++) {
      const expired = i < 6 // az adott owner 10 felvételéből 6 a lejárati koron túli
      const closed = i % 2 === 0 // felváltva zárt (szamlazott) / nyitott (javitas) státusz
      const eligible = expired && closed
      if (eligible) expectedDeleted++
      FAKE_FELVETELEK.push({
        id: `f-${owner}-${i}`,
        userId: owner,
        fajlok: null,
        createdAt: expired ? daysAgo(2000) : daysAgo(10),
        statusz: closed ? 'szamlazott' : 'javitas',
      })
    }
  }

  const res = asJson(await POST({} as never))

  expect(expectedDeleted).toBeGreaterThan(0) // a teszt-adat maga is tartalmaz jogosult jelöltet
  expect(res._json.deletedExpiredFelvetelek).toBe(expectedDeleted)
  expect(res._json.expiredErrors).toBe(0)
  expect(FAKE_FELVETELEK).toHaveLength(50 - expectedDeleted)
})

test('6) 3+ workshop, egymástól eltérő egyedi retencióval, egy purge-futáson belül — nincs kereszt-szennyeződés', async () => {
  FAKE_CUSTOM_USERS = [
    { id: 'owner-30', felvetelRetentionDays: 30 },
    { id: 'owner-90', felvetelRetentionDays: 90 },
    { id: 'owner-365', felvetelRetentionDays: 365 },
  ]
  FAKE_FELVETELEK = [
    { id: 'f-30', userId: 'owner-30', fajlok: null, createdAt: daysAgo(40), statusz: 'szamlazott' }, // 40>30 → törölhető
    { id: 'f-90', userId: 'owner-90', fajlok: null, createdAt: daysAgo(40), statusz: 'szamlazott' }, // 40<90 → NEM
    { id: 'f-365', userId: 'owner-365', fajlok: null, createdAt: daysAgo(400), statusz: 'szamlazott' }, // 400>365 → törölhető
    { id: 'f-onDefault', userId: 'owner-def', fajlok: null, createdAt: daysAgo(400), statusz: 'szamlazott' }, // 400<1825 → NEM
  ]

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(2)
  expect(FAKE_FELVETELEK.map(f => f.id).sort()).toEqual(['f-90', 'f-onDefault'])
})
