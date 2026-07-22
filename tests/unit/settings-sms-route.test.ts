import { vi, describe, test, expect, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getWorkshopUserId: vi.fn(),
  featureGuard: vi.fn(),
  getSubscription: vi.fn(),
  isFeatureEnabled: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/featureGuard', () => ({ featureGuard: mocks.featureGuard }))
vi.mock('@/lib/plan', () => ({ getSubscription: mocks.getSubscription, isFeatureEnabled: mocks.isFeatureEnabled }))
vi.mock('@/lib/prisma', () => ({ default: { user: { findUnique: mocks.userFindUnique, update: mocks.userUpdate } } }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: class {
    static json(body: unknown, init?: { status?: number }) { return { _json: body, _status: init?.status ?? 200 } }
  },
}))

import { GET, PUT } from '../../app/api/settings/sms/route'

interface JsonResult { _json: Record<string, unknown>; _status: number }
const asJson = (r: unknown) => r as JsonResult
const makeReq = (body: unknown): NextRequest =>
  ({ json: () => Promise.resolve(body) } as unknown as NextRequest)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue({ userId: 'u1', role: 'OWNER' })
  mocks.getWorkshopUserId.mockReturnValue('u1')
  mocks.featureGuard.mockResolvedValue(null)
  mocks.getSubscription.mockResolvedValue({ isActive: true, plan: 'PROFESSIONAL' })
  mocks.isFeatureEnabled.mockReturnValue(true)
  mocks.userFindUnique.mockResolvedValue({ smsNotificationsEnabled: false })
  mocks.userUpdate.mockResolvedValue({})
})

describe('GET /api/settings/sms', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(asJson(await GET())._status).toBe(401)
  })
  test('visszaadja a kapcsolo + allowed allapotot', async () => {
    mocks.userFindUnique.mockResolvedValue({ smsNotificationsEnabled: true })
    const res = asJson(await GET())
    expect(res._json).toEqual({ smsNotificationsEnabled: true, allowed: true })
  })
})

describe('PUT /api/settings/sms', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(asJson(await PUT(makeReq({ enabled: true })))._status).toBe(401)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('403, ha nem OWNER', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'u2', role: 'MECHANIC' })
    expect(asJson(await PUT(makeReq({ enabled: true })))._status).toBe(403)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('403, ha a feature-gate tiltja (nem-Pro)', async () => {
    mocks.featureGuard.mockResolvedValue({ _json: { error: 'gate' }, _status: 403 })
    expect(asJson(await PUT(makeReq({ enabled: true })))._status).toBe(403)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('400, ha a body ervenytelen', async () => {
    expect(asJson(await PUT(makeReq({ enabled: 'igen' })))._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('siker: frissit es visszaadja az uj allapotot', async () => {
    const res = asJson(await PUT(makeReq({ enabled: true })))
    expect(res._status).toBe(200)
    expect(res._json).toEqual({ ok: true, smsNotificationsEnabled: true })
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { smsNotificationsEnabled: true } }),
    )
  })
})
