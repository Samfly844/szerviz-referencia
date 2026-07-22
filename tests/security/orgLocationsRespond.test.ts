import { vi, describe, test, expect, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mock setup — hoisted. A `$transaction` mock ÚJ elem a meglévő orgStaffToggle.test.ts
// mintához képest (ld. war game Lépés 3 Counter-move, ledger B-004): a valódi Prisma
// `$transaction` egy tömb-argumentumot kap (a tömb elemei MÁR MEGHÍVOTT `prisma.user.update`
// / `prisma.orgLinkInvite.update` hívások eredménye — Promise-ok), a mocknak ezt kell
// utánoznia `Promise.all(ops)`-szal.
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  orgLinkInviteFindUnique: vi.fn(),
  orgLinkInviteUpdate: vi.fn(),
  transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  audit: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))

vi.mock('@/lib/prisma', () => ({
  default: {
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
    orgLinkInvite: {
      findUnique: mocks.orgLinkInviteFindUnique,
      update: mocks.orgLinkInviteUpdate,
    },
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))

vi.mock('@/lib/rateLimit', () => ({
  getClientIp: () => '127.0.0.1',
}))

vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _body: body, _status: init?.status ?? 200 }),
  },
}))

import { POST } from '../../app/api/szervezet/locations/respond/route'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const ME = { id: 'me1', email: 'me@x.hu', role: 'OWNER', parentOrgId: null, deactivatedAt: null }
const HEAD = { id: 'head1', partnerAdminGrantedAt: new Date(), deactivatedAt: null }

let users: Record<string, any>
let invites: Record<string, any>

function makeReq(body: unknown) {
  return { json: async () => body, headers: { get: () => null } } as any
}

beforeEach(() => {
  vi.clearAllMocks()
  users = { me1: { ...ME }, head1: { ...HEAD } }
  invites = { inv1: { id: 'inv1', orgHeadId: 'head1', email: 'me@x.hu', status: 'pending' } }
  mocks.getSession.mockResolvedValue({ userId: 'me1' })
  mocks.userFindUnique.mockImplementation(({ where }: any) => Promise.resolve(users[where.id] ?? null))
  mocks.userUpdate.mockResolvedValue({})
  mocks.orgLinkInviteFindUnique.mockImplementation(({ where }: any) => Promise.resolve(invites[where.id] ?? null))
  mocks.orgLinkInviteUpdate.mockResolvedValue({})
  mocks.transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops))
  mocks.audit.mockResolvedValue(undefined)
})

describe('POST /api/szervezet/locations/respond — meghívás elfogadás/elutasítás', () => {
  test('401 ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(401)
  })

  test('403 ha nem OWNER hívja', async () => {
    users.me1 = { ...ME, role: 'MECHANIC' }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(403)
  })

  test('403 ha a fiók deaktiválva van', async () => {
    users.me1 = { ...ME, deactivatedAt: new Date() }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(403)
  })

  test('400 érvénytelen body (Zod) — hiányzó accept mező', async () => {
    const res = await POST(makeReq({ inviteId: 'inv1' })) as any
    expect(res._status).toBe(400)
    expect(mocks.orgLinkInviteUpdate).not.toHaveBeenCalled()
  })

  test('404 inviteId nem létezik', async () => {
    const res = await POST(makeReq({ inviteId: 'nincs-ilyen', accept: true })) as any
    expect(res._status).toBe(404)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('404 a meghívó már nem pending státuszú (duplikált válasz elleni védelem)', async () => {
    invites.inv1 = { ...invites.inv1, status: 'accepted' }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(404)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('404 a meghívó email-je NEM egyezik a hívó email-jével — FŐ IDENTITÁS-VÉDELMI TESZT', async () => {
    invites.inv1 = { ...invites.inv1, email: 'masvalaki@x.hu' }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(404)
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.userUpdate).not.toHaveBeenCalled()
  })

  test('email-egyezés case-insensitive — nagy/kisbetű eltérés ELFOGADOTT azonosításnak', async () => {
    invites.inv1 = { ...invites.inv1, email: 'ME@X.HU' }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: false })) as any
    expect(res._status).toBe(200)
    expect(mocks.orgLinkInviteUpdate).toHaveBeenCalled()
  })

  test('accept:false happy path — elutasítás, orgLinkInvite.update(declined) + audit', async () => {
    const res = await POST(makeReq({ inviteId: 'inv1', accept: false })) as any
    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: true, accepted: false })
    expect(mocks.orgLinkInviteUpdate).toHaveBeenCalledWith({
      where: { id: 'inv1' },
      data: { status: 'declined', respondedAt: expect.any(Date) },
    })
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'PERMISSION_CHANGE', entityId: 'me1',
      details: expect.objectContaining({ orgLink: 'invite_declined' }),
    }))
  })

  test('409 accept:true, de a hívó parentOrgId MÁR be van állítva (verseny-védelem)', async () => {
    users.me1 = { ...ME, parentOrgId: 'other-head' }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(409)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('410 accept:true, de a szervezet-fej időközben deaktiválva lett', async () => {
    users.head1 = { ...HEAD, deactivatedAt: new Date() }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(410)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('410 accept:true, de a szervezet-fej elvesztette a partner admin jogát', async () => {
    users.head1 = { ...HEAD, partnerAdminGrantedAt: null }
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(410)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('410 accept:true, de a szervezet-fej fiókja már nem létezik', async () => {
    delete users.head1
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(410)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  test('200 happy path — accept:true, $transaction mindkét eleme meghívva + audit', async () => {
    const res = await POST(makeReq({ inviteId: 'inv1', accept: true })) as any
    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: true, accepted: true })
    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.transaction.mock.calls[0][0]).toHaveLength(2)
    expect(mocks.userUpdate).toHaveBeenCalledWith({ where: { id: 'me1' }, data: { parentOrgId: 'head1' } })
    expect(mocks.orgLinkInviteUpdate).toHaveBeenCalledWith({
      where: { id: 'inv1' },
      data: { status: 'accepted', respondedAt: expect.any(Date) },
    })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'PERMISSION_CHANGE', entityId: 'me1',
      details: expect.objectContaining({ orgLink: 'invite_accepted' }),
    }))
  })
})
