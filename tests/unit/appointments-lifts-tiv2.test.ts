import { vi, describe, test, expect, beforeEach } from 'vitest'

// TIV-2 (ws2-coverage-audit.md, HIGH): app/api/appointments/lifts/[id] PATCH+DELETE
// idegen-tulajdon branch — mostantól TENANT_ISOLATION_VIOLATION audit fut, ha a lift
// LÉTEZIK, de más tenant-é (nem, ha egyszerűen nem létezik — az nem "elgépelt ID" jel).
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  audit: vi.fn(),
  liftFindUnique: vi.fn(),
  liftUpdate: vi.fn(),
  liftDelete: vi.fn(),
  getWorkshopUserId: vi.fn(() => 'my-workshop'),
}))

vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/rateLimit', () => ({ getClientIp: () => '1.2.3.4' }))
vi.mock('@/lib/prisma', () => ({
  default: { lift: { findUnique: mocks.liftFindUnique, update: mocks.liftUpdate, delete: mocks.liftDelete } },
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { PATCH, DELETE } from '../../app/api/appointments/lifts/[id]/route'

const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = (body: unknown = {}) =>
  ({ headers: new Headers({ 'user-agent': 'vitest' }), json: () => Promise.resolve(body) }) as unknown as Request
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

const SESSION = { userId: 'admin-1', email: 'admin@szerviz.hu', workshopId: null, role: 'OWNER' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.authorize.mockResolvedValue({ ok: true, session: SESSION })
})

describe('appointments/lifts/[id] — TIV-2 audit', () => {
  test('PATCH: idegen tenant lift-je → 404 + TENANT_ISOLATION_VIOLATION audit', async () => {
    mocks.liftFindUnique.mockResolvedValue({ id: 'lift-1', userId: 'other-workshop' })
    const res = asJson(await PATCH(makeReq() as never, ctx('lift-1') as never))
    expect(res._status).toBe(404)
    expect(mocks.liftUpdate).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'TENANT_ISOLATION_VIOLATION',
      entity: 'Lift',
      entityId: 'lift-1',
      details: expect.objectContaining({ attemptedAction: 'lift:update', actualOwnerId: 'other-workshop' }),
    }))
  })

  test('PATCH: valóban nem létező lift → 404, DE NINCS audit (nem tenant-jel, csak elgépelt ID)', async () => {
    mocks.liftFindUnique.mockResolvedValue(null)
    const res = asJson(await PATCH(makeReq() as never, ctx('nope') as never))
    expect(res._status).toBe(404)
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('DELETE: idegen tenant lift-je → 404 + audit, delete NEM fut', async () => {
    mocks.liftFindUnique.mockResolvedValue({ id: 'lift-2', userId: 'other-workshop' })
    const res = asJson(await DELETE(makeReq() as never, ctx('lift-2') as never))
    expect(res._status).toBe(404)
    expect(mocks.liftDelete).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'TENANT_ISOLATION_VIOLATION', entity: 'Lift', entityId: 'lift-2',
      details: expect.objectContaining({ attemptedAction: 'lift:delete' }),
    }))
  })

  test('saját lift → nincs audit, a művelet átmegy', async () => {
    mocks.liftFindUnique.mockResolvedValue({ id: 'lift-3', userId: 'my-workshop' })
    mocks.liftDelete.mockResolvedValue({})
    const res = asJson(await DELETE(makeReq() as never, ctx('lift-3') as never))
    expect(res._status).toBe(200)
    expect(mocks.audit).not.toHaveBeenCalled()
  })
})
