import { vi, describe, test, expect, beforeEach } from 'vitest'

// A valódi rateLimit-et használjuk (nincs mockolva) — ezt teszteljük.
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  featureGuard: vi.fn(),
  sendSms: vi.fn(),
  ajanlatFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  ajanlatUpdate: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/featureGuard', () => ({ featureGuard: mocks.featureGuard }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
// Egyedi workshop-id, hogy a globális rateLimit-store ne ütközzön más tesztekkel.
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: vi.fn(() => 'sms-rl-test-workshop') }))
vi.mock('@/lib/sms', () => ({
  sendSms: mocks.sendSms,
  buildAjanlatSms: () => 'üzenet',
}))
vi.mock('@/lib/prisma', () => ({
  default: {
    ajanlat: { findFirst: mocks.ajanlatFindFirst, update: mocks.ajanlatUpdate },
    user: { findUnique: mocks.userFindUnique },
  },
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/ajanlatok/[id]/sms/route'

const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = () => ({ headers: new Headers(), json: () => Promise.resolve({ phone: '+36201234567' }) }) as unknown as Request
const call = () => POST(makeReq() as never, { params: Promise.resolve({ id: 'a1' }) } as never)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authorize.mockResolvedValue({ ok: true, session: { userId: 'sms-rl-test-workshop' } })
  mocks.featureGuard.mockResolvedValue(undefined)
  mocks.ajanlatFindFirst.mockResolvedValue({ id: 'a1', ugyfelNev: 'Teszt', publicToken: 'tok', rendszam: 'ABC123', statusz: 'KIKULVE' })
  mocks.userFindUnique.mockResolvedValue({ company: 'Szerviz Kft', name: 'Tulaj' })
  mocks.sendSms.mockResolvedValue({ success: true, skipped: true, provider: 'none' })
})

describe('ajanlatok/[id]/sms POST — per-workshop SMS rate limit (költség-védelem)', () => {
  test('20 küldés engedélyezett, a 21. 429-et ad', async () => {
    for (let i = 0; i < 20; i++) {
      const res = asJson(await call())
      expect(res._status).toBe(200)
    }
    const blocked = asJson(await call())
    expect(blocked._status).toBe(429)
    expect(blocked._json.error).toMatch(/Túl sok SMS/)
    // RLB-M (ws2-coverage-audit.md): a breach mostantól AuditLog-ba is kerül, nem csak 429.
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'RATE_LIMIT_BREACH', entity: 'Ajanlat', entityId: 'a1',
      details: expect.objectContaining({ endpoint: '/api/ajanlatok/[id]/sms' }),
    }))
  })
})
