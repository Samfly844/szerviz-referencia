import { vi, describe, test, expect, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock setup — hoisted, minden import előtt fut (a tests/security/orgStaffToggle.test.ts
// mock-mintáját követi szó szerint). A @/lib/partnerAdmin-t SZÁNDÉKOSAN NEM mockoljuk —
// a valódi `requirePartnerAdminApi` fut a mock-olt prisma felett, pontosan úgy, ahogy az
// orgStaffToggle.test.ts teszi.
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  orgLinkInviteUpsert: vi.fn(),
  orgLinkInviteDeleteMany: vi.fn(),
  audit: vi.fn(),
  rateLimit: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))

vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
    orgLinkInvite: {
      upsert: mocks.orgLinkInviteUpsert,
      deleteMany: mocks.orgLinkInviteDeleteMany,
    },
  },
}))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))

vi.mock('@/lib/rateLimit', () => ({
  rateLimit: mocks.rateLimit,
  getClientIp: () => '127.0.0.1',
}))

vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _body: body, _status: init?.status ?? 200 }),
  },
}))

import { POST, DELETE } from '../../app/api/szervezet/locations/route'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const HEAD = { id: 'head1', email: 'head@org.hu', role: 'OWNER', partnerAdminGrantedAt: new Date(), deactivatedAt: null }

let users: Record<string, any>

function makeReq(body: unknown) {
  return { json: async () => body, headers: { get: () => null } } as any
}

beforeEach(() => {
  vi.clearAllMocks()
  users = { head1: { ...HEAD } }
  mocks.getSession.mockResolvedValue({ userId: 'head1' })
  // A guard (requirePartnerAdminApi) `where: { id }`-vel keres, a POST target-lookup
  // `where: { email }`-lel — egyetlen implementáció mindkettőt kiszolgálja.
  mocks.userFindUnique.mockImplementation(({ where }: any) => {
    if (where?.id) return Promise.resolve(users[where.id] ?? null)
    if (where?.email) {
      const found = Object.values(users).find((u: any) => u.email === where.email)
      return Promise.resolve(found ?? null)
    }
    return Promise.resolve(null)
  })
  mocks.userUpdate.mockResolvedValue({})
  mocks.orgLinkInviteUpsert.mockResolvedValue({})
  mocks.orgLinkInviteDeleteMany.mockResolvedValue({ count: 0 })
  mocks.audit.mockResolvedValue(undefined)
  mocks.rateLimit.mockReturnValue({ ok: true, retryAfterSec: 0 })
})

describe('POST /api/szervezet/locations — telephely-meghívó küldése', () => {
  test('401 ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await POST(makeReq({ email: 'uj@x.hu' })) as any
    expect(res._status).toBe(401)
  })

  test('403 ha OWNER de nem partner admin', async () => {
    users.head1 = { ...HEAD, partnerAdminGrantedAt: null }
    const res = await POST(makeReq({ email: 'uj@x.hu' })) as any
    expect(res._status).toBe(403)
  })

  test('429 rate limit túllépés — nincs mutáció, RATE_LIMIT_BREACH audit', async () => {
    mocks.rateLimit.mockReturnValue({ ok: false, retryAfterSec: 60 })
    const res = await POST(makeReq({ email: 'uj@x.hu' })) as any
    expect(res._status).toBe(429)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'RATE_LIMIT_BREACH' }))
  })

  test('400 érvénytelen email (Zod)', async () => {
    const res = await POST(makeReq({ email: 'nem-egy-email' })) as any
    expect(res._status).toBe(400)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('400 saját email (önmeghívás)', async () => {
    const res = await POST(makeReq({ email: 'HEAD@org.hu' })) as any
    expect(res._status).toBe(400)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('404 nincs ilyen email-lel regisztrált fiók', async () => {
    const res = await POST(makeReq({ email: 'nincs-ilyen@x.hu' })) as any
    expect(res._status).toBe(404)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('400 cél nem OWNER szerepű', async () => {
    users.target1 = { id: 'target1', email: 't@x.hu', role: 'MECHANIC', parentOrgId: null }
    const res = await POST(makeReq({ email: 't@x.hu' })) as any
    expect(res._status).toBe(400)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('409 cél már MÁS szervezethez tartozik — nincs mutáció', async () => {
    users.target1 = { id: 'target1', email: 't@x.hu', role: 'OWNER', parentOrgId: 'other-head' }
    const res = await POST(makeReq({ email: 't@x.hu' })) as any
    expect(res._status).toBe(409)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('409 cél már A SAJÁT szervezethez tartozik — nincs mutáció', async () => {
    users.target1 = { id: 'target1', email: 't@x.hu', role: 'OWNER', parentOrgId: 'head1' }
    const res = await POST(makeReq({ email: 't@x.hu' })) as any
    expect(res._status).toBe(409)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('400 deaktivált cél OWNER fiók NEM hívható meg telephelyként (WS1.5 security-sentinel zárás, korábban WS1.4 GAP) — nincs mutáció', async () => {
    users.target1 = { id: 'target1', email: 't@x.hu', role: 'OWNER', parentOrgId: null, deactivatedAt: new Date() }
    const res = await POST(makeReq({ email: 't@x.hu' })) as any
    expect(res._status).toBe(400)
    expect(mocks.orgLinkInviteUpsert).not.toHaveBeenCalled()
  })

  test('200 happy path — orgLinkInvite.upsert + PERMISSION_CHANGE audit', async () => {
    users.target1 = { id: 'target1', email: 't@x.hu', role: 'OWNER', parentOrgId: null }
    const res = await POST(makeReq({ email: 't@x.hu' })) as any
    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: true })
    expect(mocks.orgLinkInviteUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { orgHeadId_email: { orgHeadId: 'head1', email: 't@x.hu' } },
      create: expect.objectContaining({ orgHeadId: 'head1', email: 't@x.hu', status: 'pending' }),
    }))
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'PERMISSION_CHANGE', entityId: 'target1',
      details: expect.objectContaining({ orgLink: 'invite_sent' }),
    }))
  })
})

describe('DELETE /api/szervezet/locations — telephely leválasztása', () => {
  test('401 ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await DELETE(makeReq({ locationId: 'loc1' })) as any
    expect(res._status).toBe(401)
  })

  test('403 ha OWNER de nem partner admin', async () => {
    users.head1 = { ...HEAD, partnerAdminGrantedAt: null }
    const res = await DELETE(makeReq({ locationId: 'loc1' })) as any
    expect(res._status).toBe(403)
  })

  test('400 érvénytelen locationId (üres string)', async () => {
    const res = await DELETE(makeReq({ locationId: '' })) as any
    expect(res._status).toBe(400)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('404 idegen szervezet telephelye — FŐ TENANT-IZOLÁCIÓS TESZT, nincs mutáció', async () => {
    users.loc1 = { id: 'loc1', email: 'loc1@x.hu', parentOrgId: 'other-head' }
    const res = await DELETE(makeReq({ locationId: 'loc1' })) as any
    expect(res._status).toBe(404)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
    expect(mocks.orgLinkInviteDeleteMany).not.toHaveBeenCalled()
  })

  test('404 nem létező locationId', async () => {
    const res = await DELETE(makeReq({ locationId: 'nincs-ilyen' })) as any
    expect(res._status).toBe(404)
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('200 happy path — user.update(parentOrgId:null) + orgLinkInvite.deleteMany + PERMISSION_CHANGE audit', async () => {
    users.loc1 = { id: 'loc1', email: 'loc1@x.hu', parentOrgId: 'head1' }
    const res = await DELETE(makeReq({ locationId: 'loc1' })) as any
    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: true })
    expect(mocks.userUpdate).toHaveBeenCalledWith({ where: { id: 'loc1' }, data: { parentOrgId: null } })
    expect(mocks.orgLinkInviteDeleteMany).toHaveBeenCalledWith({ where: { orgHeadId: 'head1', email: 'loc1@x.hu' } })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'PERMISSION_CHANGE', entityId: 'loc1',
      details: expect.objectContaining({ orgLink: 'unlinked' }),
    }))
  })

  test('DELETE nem hív rate limitet — dokumentált jelenlegi állapot (A6-megjegyzés, nem javítjuk)', async () => {
    users.loc1 = { id: 'loc1', email: 'loc1@x.hu', parentOrgId: 'head1' }
    const res = await DELETE(makeReq({ locationId: 'loc1' })) as any
    expect(res._status).toBe(200)
    expect(mocks.rateLimit).not.toHaveBeenCalled()
  })
})
