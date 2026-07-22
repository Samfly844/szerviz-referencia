import { vi, describe, test, expect, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getWorkshopUserId: vi.fn(),
  felvetelFindFirst: vi.fn(),
  ajanlatCreate: vi.fn(),
  audit: vi.fn(),
  featureGuard: vi.fn(),
  authorize: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/attribution', () => ({ creatorStamp: () => Promise.resolve({ createdById: 'u1', createdByName: 'Teszt Munkatárs' }) }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/featureGuard', () => ({ featureGuard: mocks.featureGuard }))
vi.mock('@/lib/rateLimit', () => ({ getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/prisma', () => ({
  default: {
    felvetel: { findFirst: mocks.felvetelFindFirst },
    ajanlat: { create: mocks.ajanlatCreate },
  },
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: class {
    static json(body: unknown, init?: { status?: number }) {
      return { _json: body, _status: init?.status ?? 200 }
    }
  },
}))

import { POST } from '../../app/api/ajanlatok/route'

interface JsonResult { _json: { id?: string; error?: string }; _status: number }
const asJson = (res: unknown): JsonResult => res as JsonResult

const FELV = '11111111-1111-1111-1111-111111111111'
function makeReq(body: unknown): NextRequest {
  return { json: () => Promise.resolve(body), headers: { get: () => null } } as unknown as NextRequest
}
const validBody = (extra: Record<string, unknown> = {}) => ({
  ugyfelNev: 'Teszt Elek',
  tetelek: [{ megnevezes: 'Fékbetét', mennyiseg: 1, egyseg: 'db', nettoAr: 10000, afaKulcs: 27 }],
  afaKulcs: 27,
  ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ userId: 'u1', email: 'o@x.hu' })
  mocks.getWorkshopUserId.mockReturnValue('u1')
  mocks.ajanlatCreate.mockResolvedValue({ id: 'aj1' })
  // Alapból a feature-gate átenged (Pro+ előfizetés). A gate saját logikáját a
  // plan.test.ts fedi; itt a route felvetelId-scope viselkedését teszteljük.
  mocks.featureGuard.mockResolvedValue(null)
  mocks.authorize.mockResolvedValue({ ok: true, session: { userId: 'u1', email: 'o@x.hu' }, tenantId: 'u1' })
})

describe('POST /api/ajanlatok', () => {
  test('401, ha nincs session', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 401, error: 'Nincs bejelentkezve' })
    expect(asJson(await POST(makeReq(validBody())))._status).toBe(401)
    expect(mocks.ajanlatCreate).not.toHaveBeenCalled()
  })

  test('feature-gate: nem-Pro előfizetés → 403, nincs create', async () => {
    mocks.featureGuard.mockResolvedValue({ _json: { error: 'gate' }, _status: 403 })
    const res = asJson(await POST(makeReq(validBody())))
    expect(res._status).toBe(403)
    expect(mocks.featureGuard).toHaveBeenCalledWith(
      expect.anything(),
      'ajanlat',
    )
    expect(mocks.ajanlatCreate).not.toHaveBeenCalled()
  })

  test('400, ha a body érvénytelen (hiányzó tetelek)', async () => {
    expect(asJson(await POST(makeReq({ ugyfelNev: 'X' })))._status).toBe(400)
  })

  test('saját workshop felvetelId-jét linkeli a create-ben', async () => {
    mocks.felvetelFindFirst.mockResolvedValue({ id: FELV })
    await POST(makeReq(validBody({ felvetelId: FELV })))
    expect(mocks.felvetelFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: FELV, userId: 'u1' } })
    )
    expect(mocks.ajanlatCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ felvetelId: FELV }) })
    )
    expect(mocks.ajanlatCreate).toHaveBeenCalledTimes(1)
  })

  test('idegen/nem létező felvetelId → 400, nincs create', async () => {
    mocks.felvetelFindFirst.mockResolvedValue(null)
    const res = asJson(await POST(makeReq(validBody({ felvetelId: FELV }))))
    expect(res._status).toBe(400)
    expect(res._json.error).toBe('Felvétel nem található')
    expect(mocks.ajanlatCreate).not.toHaveBeenCalled()
  })
})
