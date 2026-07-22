import { vi, describe, test, expect, beforeEach } from 'vitest'

// JWT-1 (ws2-coverage-audit.md, CRITICAL): refresh-token család-lopás (reuse) detektálva volt,
// de sosem került AuditLog-ba. Ez a teszt bizonyítja, hogy a POST /api/auth/refresh reuse ágán
// (és a GET/middleware-redirect ágon) most már fut egy JWT_VIOLATION audit() hívás.
const mocks = vi.hoisted(() => ({
  rotateRefreshToken: vi.fn(),
  audit: vi.fn(),
  createSession: vi.fn(),
  userFindUnique: vi.fn(),
}))

vi.mock('@/lib/refreshTokens', () => ({ rotateRefreshToken: mocks.rotateRefreshToken }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/prisma', () => ({ default: { user: { findUnique: mocks.userFindUnique } } }))
vi.mock('@/lib/session', () => ({
  createSession: mocks.createSession,
  SESSION_COOKIE: 'szerviz_session',
  REFRESH_COOKIE: 'szerviz_refresh',
  refreshCookieOptions: () => ({}),
  ACCESS_COOKIE_MAX_AGE: 86400,
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      _json: body,
      _status: init?.status ?? 200,
      cookies: { set: vi.fn(), delete: vi.fn() },
    }),
    redirect: (url: unknown) => ({ _redirect: url, cookies: { set: vi.fn(), delete: vi.fn() } }),
  },
}))

import { POST } from '../../app/api/auth/refresh/route'

const makeReq = (refreshValue: string | null) => ({
  cookies: { get: (name: string) => (name === 'szerviz_refresh' && refreshValue ? { value: refreshValue } : undefined) },
  headers: new Headers({ 'user-agent': 'vitest-agent' }),
}) as unknown as Request

beforeEach(() => {
  vi.clearAllMocks()
})

describe('POST /api/auth/refresh — reuse-detektálás audit (JWT-1)', () => {
  test('reused:true → JWT_VIOLATION audit fut, familyId/deviceId a details-ben', async () => {
    mocks.rotateRefreshToken.mockResolvedValue({
      ok: false, reused: true, userId: 'user-1', familyId: 'family-1', deviceId: 'device-1',
    })

    const res = await POST(makeReq('raw-token-abc') as never) as unknown as { _status: number; _json: { error: string } }

    expect(res._status).toBe(401)
    expect(res._json.error).toBe('reuse_detected')
    expect(mocks.audit).toHaveBeenCalledTimes(1)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'JWT_VIOLATION',
      userId: 'user-1',
      entity: 'User',
      entityId: 'user-1',
      details: expect.objectContaining({
        reason: 'refresh_token_reuse',
        context: 'refresh_token',
        familyId: 'family-1',
        deviceId: 'device-1',
      }),
    }))
  })

  test('sima invalid (nem reuse) → NINCS audit hívás', async () => {
    mocks.rotateRefreshToken.mockResolvedValue({ ok: false })

    const res = await POST(makeReq('raw-token-xyz') as never) as unknown as { _status: number; _json: { error: string } }

    expect(res._status).toBe(401)
    expect(res._json.error).toBe('invalid')
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('nincs refresh cookie → 401, NINCS audit hívás (nem "reuse", csak hiányzó token)', async () => {
    const res = await POST(makeReq(null) as never) as unknown as { _status: number; _json: { error: string } }
    expect(res._status).toBe(401)
    expect(res._json.error).toBe('no_token')
    expect(mocks.audit).not.toHaveBeenCalled()
    expect(mocks.rotateRefreshToken).not.toHaveBeenCalled()
  })
})
