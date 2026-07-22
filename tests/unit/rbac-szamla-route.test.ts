import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), featureGuard: vi.fn() }))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/featureGuard', () => ({ featureGuard: mocks.featureGuard }))
vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: vi.fn(() => 'u1') }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/szamlak/route'
const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = () => ({ headers: new Headers(), json: () => Promise.resolve({}) }) as unknown as Request

beforeEach(() => {
  vi.clearAllMocks()
  mocks.featureGuard.mockResolvedValue(null) // csomag-gate átengedi
})

describe('szamlak POST — invoice:write gate', () => {
  test('tiltott szerep (MECHANIC) → 403, action helyes, featureGuard meg sem hívódik', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await POST(makeReq() as never))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('invoice:write')
    expect(mocks.featureGuard).not.toHaveBeenCalled()
  })
})
