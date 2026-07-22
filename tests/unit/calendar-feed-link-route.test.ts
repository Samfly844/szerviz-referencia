import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getSubscription: vi.fn(),
  isFeatureEnabled: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))
vi.mock('@/lib/plan', () => ({ getSubscription: mocks.getSubscription, isFeatureEnabled: mocks.isFeatureEnabled }))
vi.mock('@/lib/prisma', () => ({ default: { user: { findUnique: mocks.userFindUnique, update: mocks.userUpdate } } }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('next/server', () => ({
  NextResponse: class {
    static json(body: unknown, init?: { status?: number }) { return { _json: body, _status: init?.status ?? 200 } }
  },
}))

import { GET, POST, DELETE } from '../../app/api/calendar/feed-link/route'

interface JsonResult { _json: Record<string, unknown>; _status: number }
const asJson = (r: unknown) => r as JsonResult

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.com'
  mocks.getSession.mockResolvedValue({ userId: 'u1', role: 'OWNER' })
  mocks.getSubscription.mockResolvedValue({ isActive: true })
  mocks.isFeatureEnabled.mockReturnValue(true)
  mocks.userFindUnique.mockResolvedValue({ calendarFeedToken: null })
  mocks.userUpdate.mockResolvedValue({})
})

describe('guard', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    expect(asJson(await POST())._status).toBe(401)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('403, ha nem Pro', async () => {
    mocks.isFeatureEnabled.mockReturnValue(false)
    expect(asJson(await POST())._status).toBe(403)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
  test('403, ha nem OWNER', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'u2', role: 'MECHANIC' })
    expect(asJson(await POST())._status).toBe(403)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
})

describe('GET', () => {
  test('kikapcsolt allapot', async () => {
    const res = asJson(await GET())
    expect(res._json).toEqual({ enabled: false, token: null, url: null })
  })
  test('bekapcsolt allapot URL-lel', async () => {
    mocks.userFindUnique.mockResolvedValue({ calendarFeedToken: 'tok-9' })
    const res = asJson(await GET())
    expect(res._json.enabled).toBe(true)
    expect(res._json.token).toBe('tok-9')
    expect(res._json.url).toBe('https://app.example.com/api/calendar/tok-9')
  })
})

describe('POST', () => {
  test('general token + auditol, ha eddig nem volt', async () => {
    const res = asJson(await POST())
    expect(res._json.enabled).toBe(true)
    expect(typeof res._json.token).toBe('string')
    expect(String(res._json.url)).toContain('/api/calendar/')
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' } }),
    )
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PERMISSION_CHANGE',
        entity: 'User',
        details: expect.objectContaining({ calendarFeed: 'enabled' }),
      }),
    )
  })
  test('ujragenerál: a token kulonbozik a regitol', async () => {
    mocks.userFindUnique.mockResolvedValue({ calendarFeedToken: 'regi-token' })
    const res = asJson(await POST())
    expect(res._json.token).not.toBe('regi-token')
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PERMISSION_CHANGE',
        entity: 'User',
        details: expect.objectContaining({ calendarFeed: 'regenerated' }),
      }),
    )
  })
})

describe('DELETE', () => {
  test('kikapcsol + auditol', async () => {
    const res = asJson(await DELETE())
    expect(res._json).toEqual({ enabled: false, token: null, url: null })
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' }, data: { calendarFeedToken: null } }),
    )
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PERMISSION_CHANGE',
        entity: 'User',
        details: expect.objectContaining({ calendarFeed: 'disabled' }),
      }),
    )
  })
})
