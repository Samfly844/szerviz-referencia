import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn() }))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: vi.fn(() => 'u1') }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/appointments/route'
const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = () => ({ headers: new Headers(), json: () => Promise.resolve({}) }) as unknown as Request

beforeEach(() => { vi.clearAllMocks() })

describe('appointments POST — appointment:write gate', () => {
  test('tiltott szerep → 403, action helyes', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await POST(makeReq() as never))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('appointment:write')
  })
})
