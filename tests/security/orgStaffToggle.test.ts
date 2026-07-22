import { vi, describe, test, expect, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock setup — hoisted, minden import előtt fut
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  userFindUnique: vi.fn(),
  userFindMany: vi.fn(),
  userUpdate: vi.fn(),
  apiTokenDeleteMany: vi.fn(),
  audit: vi.fn(),
  rateLimit: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))

vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: mocks.userFindUnique,
      findMany: mocks.userFindMany,
      update: mocks.userUpdate,
    },
    apiToken: { deleteMany: mocks.apiTokenDeleteMany },
  },
}))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))

vi.mock('@/lib/rateLimit', () => ({
  rateLimit: mocks.rateLimit,
  getClientIp: () => '127.0.0.1',
}))

vi.mock('@/lib/observability/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _body: body, _status: init?.status ?? 200 }),
  },
}))

import { PATCH } from '../../app/api/szervezet/munkatarsak/[id]/route'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const HEAD = { id: 'head1', email: 'head@org.hu', role: 'OWNER', partnerAdminGrantedAt: new Date(), deactivatedAt: null }

let users: Record<string, any>

function makeReq(body: unknown) {
  return { json: async () => body, headers: { get: () => null } } as any
}
function ctx(id: string) {
  return { params: Promise.resolve({ id }) }
}

beforeEach(() => {
  vi.clearAllMocks()
  users = { head1: { ...HEAD } }
  mocks.getSession.mockResolvedValue({ userId: 'head1' })
  mocks.userFindUnique.mockImplementation(({ where }: any) => Promise.resolve(users[where.id] ?? null))
  // org scope: head1 + loc1 (loc1 a head1 altelephelye)
  mocks.userFindMany.mockResolvedValue([{ id: 'loc1' }])
  mocks.userUpdate.mockResolvedValue({})
  mocks.apiTokenDeleteMany.mockResolvedValue({ count: 0 })
  mocks.audit.mockResolvedValue(undefined)
  mocks.rateLimit.mockReturnValue({ ok: true, retryAfterSec: 0 })
})

describe('PATCH /api/szervezet/munkatarsak/[id] — partner admin staff toggle', () => {
  test('401 ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(401)
  })

  test('403 ha OWNER de nem partner admin', async () => {
    users.head1 = { ...HEAD, partnerAdminGrantedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(403)
  })

  test('400 érvénytelen action', async () => {
    const res = await PATCH(makeReq({ action: 'nuke' }), ctx('m1')) as any
    expect(res._status).toBe(400)
  })

  test('404 idegen szervezet munkatársa (workshopId nincs scope-ban) — nincs mutáció', async () => {
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'MECHANIC', workshopId: 'foreign', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(404)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
    expect(mocks.apiTokenDeleteMany).not.toHaveBeenCalled()
  })

  test('404 scope-ban lévő OWNER (rossz szerep) — nincs mutáció', async () => {
    users.m1 = { id: 'm1', email: 'o@x.hu', role: 'OWNER', workshopId: 'loc1', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(404)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('deaktiválás happy path: mezők + apiToken törlés + audit', async () => {
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'MECHANIC', workshopId: 'loc1', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: true })
    expect(mocks.userUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'm1' },
      data: expect.objectContaining({ deactivatedBy: 'head@org.hu', deactivatedReason: null }),
    }))
    expect(mocks.apiTokenDeleteMany).toHaveBeenCalledWith({ where: { userId: 'm1' } })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'USER_DEACTIVATE', entityId: 'm1', workshopId: 'loc1',
    }))
  })

  test('idempotens deaktiválás: már inaktív → alreadyDeactivated, nincs mutáció', async () => {
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'MECHANIC', workshopId: 'loc1', deactivatedAt: new Date() }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._body).toEqual({ ok: true, alreadyDeactivated: true })
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('reaktiválás happy path: mezők nullázva + USER_REACTIVATE audit', async () => {
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'RECEPTIONIST', workshopId: 'loc1', deactivatedAt: new Date() }
    const res = await PATCH(makeReq({ action: 'reactivate' }), ctx('m1')) as any
    expect(res._status).toBe(200)
    expect(mocks.userUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: { deactivatedAt: null, deactivatedBy: null, deactivatedReason: null },
    }))
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'USER_REACTIVATE', entityId: 'm1' }))
  })

  test('idempotens reaktiválás: már aktív → alreadyActive, nincs mutáció', async () => {
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'MECHANIC', workshopId: 'loc1', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'reactivate' }), ctx('m1')) as any
    expect(res._body).toEqual({ ok: true, alreadyActive: true })
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('VIEWER staff is toggle-elheto (deaktivalas happy path)', async () => {
    users.m1 = { id: 'm1', email: 'v@x.hu', role: 'VIEWER', workshopId: 'loc1', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(200)
    expect(mocks.userUpdate).toHaveBeenCalled()
  })

  test('429 rate limit túllépés', async () => {
    mocks.rateLimit.mockReturnValue({ ok: false, retryAfterSec: 60 })
    users.m1 = { id: 'm1', email: 'm@x.hu', role: 'MECHANIC', workshopId: 'loc1', deactivatedAt: null }
    const res = await PATCH(makeReq({ action: 'deactivate' }), ctx('m1')) as any
    expect(res._status).toBe(429)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })
})
