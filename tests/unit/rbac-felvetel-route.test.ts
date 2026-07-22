import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn() }))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/r2', () => ({ r2: {}, R2_BUCKET: 'b', R2_PUBLIC_URL: 'u' }))
vi.mock('@/lib/plan', () => ({ getSubscription: vi.fn(), canAccess: vi.fn(), canExceed: vi.fn(), getPlanLimits: vi.fn() }))
vi.mock('@/lib/usage', () => ({ getWorkshopUsage: vi.fn() }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: vi.fn(() => 'u1') }))
vi.mock('@/lib/observability/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/observability/opentelemetry', () => ({ resolveTraceId: () => 't', getLatencyMs: () => 0 }))
vi.mock('@/lib/uploads', () => ({ ALLOWED_EXTENSIONS: [], MAX_UPLOAD_BYTES: 1, MAX_UPLOAD_MB: 1, extToTipus: () => 'kep' }))
vi.mock('@aws-sdk/client-s3', () => ({ PutObjectCommand: class {}, HeadObjectCommand: class {} }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/felvetelek/route'
const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = () => ({ headers: new Headers() }) as unknown as Request

beforeEach(() => { vi.clearAllMocks() })

describe('felvetelek POST — felvetel:write gate', () => {
  test('tiltott szerep (authorize !ok) → a status visszaadva, nem lép tovább', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await POST(makeReq() as never))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('felvetel:write')
  })
  test('nincs session → 401 (authorize adja)', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 401, error: 'Nincs bejelentkezve' })
    expect(asJson(await POST(makeReq() as never))._status).toBe(401)
  })
})
