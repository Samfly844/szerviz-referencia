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

describe('GET /api/settings/retention', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(asJson(await GET())._status).toBe(401)
  })

  test('null egyedi beállítás esetén az 5 éves alapértelmezettet adja vissza effektívként', async () => {
    const res = asJson(await GET())
    expect(res._json.felvetelRetentionDays).toBeNull()
    expect(res._json.effectiveDays).toBe(1825)
    expect(res._json.approxYears).toBe(5)
    expect(res._json.defaultDays).toBe(1825)
    expect(res._json.minDays).toBe(30)
    expect(res._json.maxDays).toBe(3650)
  })

  test('beállított egyedi érték esetén azt adja vissza effektívként', async () => {
    mocks.userFindUnique.mockResolvedValue({ felvetelRetentionDays: 400 })
    const res = asJson(await GET())
    expect(res._json.felvetelRetentionDays).toBe(400)
    expect(res._json.effectiveDays).toBe(400)
  })
})

describe('PUT /api/settings/retention', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(asJson(await PUT(makeReq({ felvetelRetentionDays: 400 })))._status).toBe(401)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('403, ha nem OWNER', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'emp-1', role: 'MECHANIC' })
    expect(asJson(await PUT(makeReq({ felvetelRetentionDays: 400 })))._status).toBe(403)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha a minimumnál kisebb értéket ad meg (Zod korlát)', async () => {
    expect(asJson(await PUT(makeReq({ felvetelRetentionDays: 10 })))._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha a maximumnál nagyobb értéket ad meg (Zod korlát)', async () => {
    expect(asJson(await PUT(makeReq({ felvetelRetentionDays: 999999 })))._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('400, ha nem szám és nem null', async () => {
    expect(asJson(await PUT(makeReq({ felvetelRetentionDays: 'sok' })))._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('siker: sávon belüli érték elmentve', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: 400 })))
    expect(res._status).toBe(200)
    expect(res._json).toMatchObject({ ok: true, felvetelRetentionDays: 400, effectiveDays: 400 })
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'owner-1' }, data: { felvetelRetentionDays: 400 } }),
    )
  })

  test('siker: null visszaállítja az alapértelmezettre', async () => {
    const res = asJson(await PUT(makeReq({ felvetelRetentionDays: null })))
    expect(res._status).toBe(200)
    expect(res._json).toMatchObject({ ok: true, felvetelRetentionDays: null, effectiveDays: 1825 })
  })
})
