import { vi, describe, test, expect, beforeEach } from 'vitest'

// ── Fake "adatbázis" — a felvetel.findMany/deleteMany mock ezen szűr, hogy valósan
// szimulálja a Prisma where-feltételeket (userId in/notIn, createdAt lte, statusz in). ──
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

let FAKE_FELVETELEK: FakeFelvetel[]
const callOrder: string[] = []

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
}))

vi.mock('@/lib/cronAuth', () => ({ requireCronSecret: mocks.requireCronSecret }))
vi.mock('@/lib/cronLock', () => ({ tryAcquireCronLock: mocks.tryAcquireCronLock, releaseCronLock: mocks.releaseCronLock }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/r2', () => ({ r2: { send: mocks.r2Send }, R2_BUCKET: 'test-bucket' }))
vi.mock('@/lib/observability/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }))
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

beforeEach(() => {
  vi.clearAllMocks()
  callOrder.length = 0

  // Két workshop: owner-A egyedi (rövid, 60 napos) retenciót állított be; owner-B a null-retenciós
  // (5 éves, 1825 napos) alapértelmezetten maradt. MINDKÉT felvétel 100 napja, LEZÁRT (szamlazott)
  // állapotban jött létre — ugyanaz a kor, MÁS eredmény, kizárólag a konfigurált érték miatt.
  FAKE_FELVETELEK = [
    { id: 'fA1', userId: 'owner-A', fajlok: JSON.stringify([{ public_id: 'uploads/owner-A/x.jpg' }]), createdAt: daysAgo(100), statusz: 'szamlazott' },
    { id: 'fB1', userId: 'owner-B', fajlok: JSON.stringify([{ public_id: 'uploads/owner-B/y.jpg' }]), createdAt: daysAgo(100), statusz: 'szamlazott' },
  ]

  mocks.userFindMany.mockImplementation(() =>
    Promise.resolve([{ id: 'owner-A', felvetelRetentionDays: 60 }]),
  )

  mocks.felvFindMany.mockImplementation(({ where }: { where: { userId?: { in?: string[]; notIn?: string[] }; createdAt?: { lte: Date }; statusz?: { in: string[] } } }) => {
    let rows = FAKE_FELVETELEK
    if (where.userId?.in) rows = rows.filter(r => where.userId!.in!.includes(r.userId))
    if (where.userId?.notIn) rows = rows.filter(r => !where.userId!.notIn!.includes(r.userId))
    if (where.createdAt?.lte) rows = rows.filter(r => r.createdAt.getTime() <= where.createdAt!.lte.getTime())
    if (where.statusz?.in) rows = rows.filter(r => where.statusz!.in.includes(r.statusz))
    return Promise.resolve(rows.map(r => ({ ...r })))
  })

  mocks.felvDeleteMany.mockImplementation(({ where }: { where: { id?: string; userId?: string; createdAt?: { lte: Date }; statusz?: { in: string[] } } }) => {
    if (where.id) {
      const idx = FAKE_FELVETELEK.findIndex(r =>
        r.id === where.id &&
        r.createdAt.getTime() <= where.createdAt!.lte.getTime() &&
        where.statusz!.in.includes(r.statusz),
      )
      if (idx >= 0) {
        FAKE_FELVETELEK.splice(idx, 1)
        callOrder.push(`db-delete:${where.id}`)
        return Promise.resolve({ count: 1 })
      }
      return Promise.resolve({ count: 0 })
    }
    return Promise.resolve({ count: 0 })
  })

  mocks.r2Send.mockImplementation((cmd: unknown) => {
    const key = (cmd as { input?: { Delete?: { Objects?: { Key: string }[] } } })?.input?.Delete?.Objects?.[0]?.Key
    callOrder.push(`r2-delete:${key}`)
    return Promise.resolve({})
  })

  mocks.audit.mockImplementation((params: unknown) => {
    const entityId = (params as { entityId?: string | null }).entityId
    callOrder.push(`audit:${entityId}`)
    return Promise.resolve()
  })
})

test('a workshop-szintű egyedi retenció ténylegesen hat a purge-re: ugyanolyan korú felvétel közül csak a rövidebb (60 napos) retenciójú workshopé törlődik', async () => {
  const res = asJson(await POST({} as never))

  expect(res._status).toBe(200)
  expect(res._json.deletedExpiredFelvetelek).toBe(1)

  // owner-A (60 napos egyedi retenció) felvétele törölve: DB törölve...
  expect(mocks.felvDeleteMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ id: 'fA1' }) }),
  )
  // ...R2-fájlja is törölve...
  expect(mocks.r2Send).toHaveBeenCalledTimes(1)
  // ...és audit-naplózva, a konfigurált retentionDays-szel a details-ben.
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
    action: 'DELETE',
    entity: 'Felvetel',
    entityId: 'fA1',
    userId: 'owner-A',
    details: expect.objectContaining({ retentionDays: 60 }),
  }))

  // owner-B (null → 1825 napos alapértelmezett) felvétele UGYANOLYAN korú (100 napos), de az 5 éves
  // alapértelmezett mellett még NEM jár le → SOSEM törlődhet idő előtt.
  expect(FAKE_FELVETELEK.some(f => f.id === 'fB1')).toBe(true)
  expect(mocks.felvDeleteMany).not.toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ id: 'fB1' }) }),
  )
  expect(mocks.audit).not.toHaveBeenCalledWith(expect.objectContaining({ entityId: 'fB1' }))

  // Sorrend-garancia: DB-törlés → R2-törlés → audit (SOSEM fordítva — TOCTOU/árva-fájl védelem).
  expect(callOrder).toEqual(['db-delete:fA1', 'r2-delete:uploads/owner-A/x.jpg', 'audit:fA1'])
})

test('élő (nyitott) munkalaphoz kötött felvétel akkor sem törlődik, ha a retenciós idő már lejárt', async () => {
  // owner-A retenciója 60 nap, a felvétel 100 napos → időben lejárt, DE a munka még aktív (javitas).
  FAKE_FELVETELEK = [
    { id: 'fA1', userId: 'owner-A', fajlok: null, createdAt: daysAgo(100), statusz: 'javitas' },
  ]

  const res = asJson(await POST({} as never))

  expect(res._json.deletedExpiredFelvetelek).toBe(0)
  expect(mocks.felvDeleteMany).not.toHaveBeenCalled()
  expect(mocks.audit).not.toHaveBeenCalled()
  expect(FAKE_FELVETELEK).toHaveLength(1)
})
