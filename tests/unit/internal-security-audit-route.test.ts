import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'

// app/api/internal/security-audit — a middleware Edge→Node audit-relay fogadó vége
// (JWT-2 / RLB-C1, ws2-coverage-audit.md). timingSafeEqual titok + Zod + audit().
const mocks = vi.hoisted(() => ({ audit: vi.fn(), rateLimit: vi.fn() }))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/rateLimit', () => ({ rateLimit: mocks.rateLimit }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _json: body, _status: init?.status ?? 200 }),
  },
}))

import { POST } from '../../app/api/internal/security-audit/route'

const SECRET = 'internal-secret-value-1234567890'

function makeReq(opts: { secret?: string | null; body?: unknown; badJson?: boolean }) {
  return {
    headers: { get: (k: string) => (k === 'x-internal-audit-secret' ? (opts.secret ?? null) : null) },
    json: opts.badJson
      ? () => Promise.reject(new Error('bad json'))
      : () => Promise.resolve(opts.body ?? {}),
  } as unknown as Request
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.INTERNAL_AUDIT_SECRET = SECRET
  mocks.rateLimit.mockReturnValue({ ok: true, remaining: 299, retryAfterSec: 0 })
})

afterEach(() => {
  delete process.env.INTERNAL_AUDIT_SECRET
})

describe('POST /api/internal/security-audit', () => {
  test('hiányzó/rossz titok → 401, audit NEM hívódik', async () => {
    const res = await POST(makeReq({ secret: 'rossz' }) as never) as unknown as { _status: number }
    expect(res._status).toBe(401)
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('nincs konfigurálva INTERNAL_AUDIT_SECRET → mindig 401 (fail-closed)', async () => {
    delete process.env.INTERNAL_AUDIT_SECRET
    const res = await POST(makeReq({ secret: SECRET }) as never) as unknown as { _status: number }
    expect(res._status).toBe(401)
  })

  test('rate-limitelt hívó → 429', async () => {
    mocks.rateLimit.mockReturnValue({ ok: false, remaining: 0, retryAfterSec: 5 })
    const res = await POST(makeReq({ secret: SECRET }) as never) as unknown as { _status: number }
    expect(res._status).toBe(429)
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('érvénytelen payload (Zod) → 400', async () => {
    const res = await POST(makeReq({ secret: SECRET, body: { action: 'NOT_A_REAL_ACTION' } }) as never) as unknown as { _status: number }
    expect(res._status).toBe(400)
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('helyes JWT_VIOLATION payload → audit() JWT_VIOLATION-nal, SecurityEvent entitással', async () => {
    const res = await POST(makeReq({
      secret: SECRET,
      body: {
        action: 'JWT_VIOLATION', context: 'middleware_dashboard', path: '/dashboard',
        ip: '1.2.3.4', userAgent: 'ua', reason: 'algorithm_tamper', tokenPrefix: 'eyJhbGciOiJIUzI1NiJ9',
      },
    }) as never) as unknown as { _status: number; _json: { ok: boolean } }

    expect(res._status).toBe(200)
    expect(res._json.ok).toBe(true)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'JWT_VIOLATION',
      entity: 'SecurityEvent',
      ip: '1.2.3.4',
      details: expect.objectContaining({ reason: 'algorithm_tamper', context: 'middleware_dashboard' }),
    }))
  })

  test('helyes RATE_LIMIT_BREACH payload → audit() RATE_LIMIT_BREACH-csal, User entitással', async () => {
    const res = await POST(makeReq({
      secret: SECRET,
      body: {
        action: 'RATE_LIMIT_BREACH', context: 'middleware_global_rate_limit', path: '/api/felvetelek',
        ip: '9.9.9.9', userAgent: 'ua', limitKey: '9.9.9.9:/api/felvetelek',
      },
    }) as never) as unknown as { _status: number; _json: { ok: boolean } }

    expect(res._status).toBe(200)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'RATE_LIMIT_BREACH',
      entity: 'User',
      ip: '9.9.9.9',
      details: expect.objectContaining({ limitKey: '9.9.9.9:/api/felvetelek', scope: 'middleware' }),
    }))
  })
})
