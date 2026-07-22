import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'

// app/api/health/deep — mély, függőség-ellenőrző health-check (ws2-coverage-audit.md 2. rész).
const mocks = vi.hoisted(() => ({ queryRaw: vi.fn(), r2Send: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ default: { $queryRaw: mocks.queryRaw } }))
vi.mock('@/lib/r2', () => ({ r2: { send: mocks.r2Send }, R2_BUCKET: 'test-bucket' }))

import { GET } from '../../app/api/health/deep/route'

const SECRET = 'health-deep-secret-value-1234567890'

function makeReq(auth?: string) {
  return {
    headers: { get: (k: string) => (k === 'authorization' ? (auth ?? null) : null) },
  } as unknown as Request
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.HEALTH_DEEP_SECRET = SECRET
  // A modul-szintű cache-t minden teszt előtt ürítjük — enélkül a tesztek
  // egymást "látnák" a 7s TTL miatt.
  ;(globalThis as unknown as { __deepHealthCache?: unknown }).__deepHealthCache = undefined
  mocks.queryRaw.mockResolvedValue([{ '?column?': 1 }])
  mocks.r2Send.mockResolvedValue({})
})

afterEach(() => {
  delete process.env.HEALTH_DEEP_SECRET
})

describe('GET /api/health/deep', () => {
  test('titok nélkül → 401', async () => {
    delete process.env.HEALTH_DEEP_SECRET
    const res = await GET(makeReq(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(401)
  })

  test('rossz Bearer token → 401', async () => {
    const res = await GET(makeReq('Bearer rossz-token') as never)
    expect(res.status).toBe(401)
  })

  test('hiányzó Authorization header → 401', async () => {
    const res = await GET(makeReq() as never)
    expect(res.status).toBe(401)
  })

  test('helyes titok, DB+R2 elérhető → 200, status:ok', async () => {
    const res = await GET(makeReq(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.status).toBe('ok')
    expect(body.checks.db.ok).toBe(true)
    expect(body.checks.r2.ok).toBe(true)
    expect(typeof body.checks.db.latencyMs).toBe('number')
    expect(body.cachedAt).toBeTruthy()
  })

  test('DB hibázik → MÉG MINDIG 200, de status:degraded és db.ok:false', async () => {
    mocks.queryRaw.mockRejectedValue(new Error('connection refused'))
    const res = await GET(makeReq(`Bearer ${SECRET}`) as never)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.status).toBe('degraded')
    expect(body.checks.db.ok).toBe(false)
    expect(body.checks.r2.ok).toBe(true)
  })

  test('R2 hibázik → degraded, r2.ok:false', async () => {
    mocks.r2Send.mockRejectedValue(new Error('bucket not found'))
    const res = await GET(makeReq(`Bearer ${SECRET}`) as never)
    const body = await res.json()
    expect(body.status).toBe('degraded')
    expect(body.checks.r2.ok).toBe(false)
    expect(body.checks.db.ok).toBe(true)
  })

  test('cache: két egymást követő hívás közül a második NEM hív újra DB/R2-t (TTL-ablakon belül)', async () => {
    await GET(makeReq(`Bearer ${SECRET}`) as never)
    await GET(makeReq(`Bearer ${SECRET}`) as never)
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1)
    expect(mocks.r2Send).toHaveBeenCalledTimes(1)
  })
})
