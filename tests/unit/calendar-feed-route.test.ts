import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  apptFindMany: vi.fn(),
  getSubscription: vi.fn(),
  isFeatureEnabled: vi.fn(),
  rateLimit: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  default: { user: { findUnique: mocks.userFindUnique }, appointment: { findMany: mocks.apptFindMany } },
}))
vi.mock('@/lib/plan', () => ({ getSubscription: mocks.getSubscription, isFeatureEnabled: mocks.isFeatureEnabled }))
vi.mock('@/lib/rateLimit', () => ({
  rateLimit: mocks.rateLimit,
  getClientIp: () => '1.2.3.4',
}))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))

import { GET } from '../../app/api/calendar/[token]/route'

const makeCtx = (token: string) => ({ params: Promise.resolve({ token }) })
const makeReq = () => ({ headers: new Headers() }) as unknown as Request

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rateLimit.mockReturnValue({ ok: true, remaining: 59, retryAfterSec: 0 })
  mocks.userFindUnique.mockResolvedValue({ id: 'u1', company: 'Teszt Szerviz', name: 'Teszt Elek' })
  mocks.getSubscription.mockResolvedValue({ isActive: true })
  mocks.isFeatureEnabled.mockReturnValue(true)
  mocks.apptFindMany.mockResolvedValue([
    {
      id: 'a1', datum: new Date('2026-06-21T08:00:00.000Z'), idotartamPerc: 60,
      rendszam: 'ABC-123', ugyfelNev: 'Teszt Elek', ugyfelTelefon: null, megjegyzes: null,
      createdAt: new Date('2026-06-20T10:00:00.000Z'), updatedAt: new Date('2026-06-20T10:00:00.000Z'),
      serviceType: { nev: 'Olajcsere' }, lift: null,
    },
  ])
})

describe('GET /api/calendar/[token]', () => {
  test('200 + text/calendar + VEVENT ervenyies tokenre', async () => {
    const res = await GET(makeReq(), makeCtx('tok-1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/calendar')
    const body = await res.text()
    expect(body).toContain('BEGIN:VCALENDAR')
    expect(body).toContain('BEGIN:VEVENT')
    expect(body).toContain('SUMMARY:ABC-123 – Olajcsere')
  })

  test('404 ismeretlen tokenre', async () => {
    mocks.userFindUnique.mockResolvedValue(null)
    const res = await GET(makeReq(), makeCtx('nincs'))
    expect(res.status).toBe(404)
    expect(mocks.apptFindMany).not.toHaveBeenCalled()
  })

  test('403, ha nem Pro (isFeatureEnabled false)', async () => {
    mocks.isFeatureEnabled.mockReturnValue(false)
    const res = await GET(makeReq(), makeCtx('tok-1'))
    expect(res.status).toBe(403)
    expect(mocks.apptFindMany).not.toHaveBeenCalled()
  })

  test('429, ha a rate limit blokkol', async () => {
    mocks.rateLimit.mockReturnValue({ ok: false, remaining: 0, retryAfterSec: 30 })
    const res = await GET(makeReq(), makeCtx('tok-1'))
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('30')
    expect(mocks.userFindUnique).not.toHaveBeenCalled()
    // RLB-M (ws2-coverage-audit.md): IP-szintű breach is auditált, user még ismeretlen ilyenkor.
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'RATE_LIMIT_BREACH', entity: 'User', details: expect.objectContaining({ scope: 'ip' }),
    }))
  })

  test('a token-szintu limit blokkol, ha az IP-szintu atmegy (ketretegu)', async () => {
    mocks.rateLimit.mockReturnValueOnce({ ok: true, remaining: 119, retryAfterSec: 0 })   // IP-limit: ok
    mocks.rateLimit.mockReturnValueOnce({ ok: false, remaining: 0, retryAfterSec: 42 })    // token-limit: blokk
    const res = await GET(makeReq(), makeCtx('tok-1'))
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('42')
    expect(mocks.userFindUnique).toHaveBeenCalled()
    expect(mocks.apptFindMany).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: 'u1', details: expect.objectContaining({ scope: 'token' }),
    }))
  })

  test('a lekerdezes kizarja a lemondott idopontokat es 60 napos ablakot hasznal', async () => {
    await GET(makeReq(), makeCtx('tok-1'))
    const arg = mocks.apptFindMany.mock.calls[0][0]
    expect(arg.where.userId).toBe('u1')
    expect(arg.where.statusz).toEqual({ not: 'lemondott' })
    expect(arg.where.datum.gte).toBeInstanceOf(Date)
  })
})
