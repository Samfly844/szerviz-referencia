// Mélyebb edge-case katalógus a app/api/settings/retention/route.ts GET/PUT végpontjaira —
// a tests/unit/settings-retention-route.test.ts-ben MÁR lefedett alapeseteken TÚLMUTATÓ,
// tenant-izolációs és bemenet-validációs résekre fókuszálva.

import { vi, describe, test, expect, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getWorkshopUserId: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/prisma', () => ({ default: { user: { findUnique: mocks.userFindUnique, update: mocks.userUpdate } } }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: class {
    static json(body: unknown, init?: { status?: number }) { return { _json: body, _status: init?.status ?? 200 } }
  },
}))

import { GET, PUT } from '../../app/api/settings/retention/route'

interface JsonResult { _json: Record<string, unknown>; _status: number }
const asJson = (r: unknown) => r as JsonResult
const makeReq = (body: unknown): NextRequest =>
  ({ json: () => Promise.resolve(body) } as unknown as NextRequest)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ userId: 'owner-1', role: 'OWNER' })
  mocks.getWorkshopUserId.mockReturnValue('owner-1')
  mocks.userFindUnique.mockResolvedValue({ felvetelRetentionDays: null })
  mocks.userUpdate.mockResolvedValue({})
})

describe('GET — tenant-izoláció + hiányzó DB-rekord', () => {
  test('alkalmazotti session esetén a MŰHELY (tulajdonos) beállítását kérdezi le, NEM a saját userId-ját', async () => {
    // Ha a GET valaha `session.userId`-t használna `getWorkshopUserId(session)` helyett, ez a teszt
    // elbukna: az alkalmazott a saját (nem létező/üres) user-sorát látná a műhely retenciója helyett.
    mocks.getSession.mockResolvedValue({ userId: 'emp-employee', role: 'MECHANIC', workshopId: 'owner-77' })
    mocks.getWorkshopUserId.mockReturnValue('owner-77')
    mocks.userFindUnique.mockResolvedValue({ felvetelRetentionDays: 200 })

    const res = asJson(await GET())

    expect(mocks.userFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner-77' } }))
    expect(res._json.felvetelRetentionDays).toBe(200)
  })

  test('ha a user-rekord nem található (findUnique null), az alapértelmezettre esik vissza összeomlás helyett', async () => {
    mocks.userFindUnique.mockResolvedValue(null)

    const res = asJson(await GET())

    expect(res._status).toBe(200)
    expect(res._json.felvetelRetentionDays).toBeNull()
    expect(res._json.effectiveDays).toBe(1825)
  })
})

describe('PUT — bemenet-validáció mélyebb esetei', () => {
  test('400, ha a body nem valid JSON (req.json() elutasítja a promise-t)', async () => {
    const badReq = { json: () => Promise.reject(new Error('bad json')) } as unknown as NextRequest

    const res = asJson(await PUT(badReq))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha a felvetelRetentionDays mező teljesen hiányzik a body-ból', async () => {
    const res = asJson(await PUT(makeReq({})))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha tört (nem egész) számot ad meg', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 400.5 })))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha negatív értéket ad meg', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: -30 })))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('siker: PONTOSAN a minimum (30 nap) elfogadott — inkluzív alsó határ, nem utasítja el off-by-one hibával', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 30 })))

    expect(res._status).toBe(200)
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { felvetelRetentionDays: 30 } }),
    )
  })

  test('siker: PONTOSAN a maximum (3650 nap) elfogadott — inkluzív felső határ, nem utasítja el off-by-one hibával', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 3650 })))

    expect(res._status).toBe(200)
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { felvetelRetentionDays: 3650 } }),
    )
  })

  test('400, ha eggyel a minimum ALATT ad meg értéket (29 nap) — off-by-one védelem', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 29 })))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha eggyel a maximum FELETT ad meg értéket (3651 nap) — off-by-one védelem', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 3651 })))

    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
})
