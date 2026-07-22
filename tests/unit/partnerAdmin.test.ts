// lib/partnerAdmin.ts — a szervezet-modul EGYETLEN olvasási pontja (l. a fájl saját doc-kommentje).
// Minden más szervezet/** teszt (orgLocations, orgLocationsRespond, orgStaffToggle, orgReports)
// vagy MOCKOLJA ezt a modult, vagy csak a requirePartnerAdminApi()-t futtatja végig valós logikával —
// a getOrgLocations/getOrgScopeUserIds/isPartnerAdmin tényleges implementációja SEHOL nincs közvetlenül
// egységtesztelve. Ez a fájl ezt a hiányt zárja le: a tenant-izoláció alapját adó szűrési logikát
// (parentOrgId szerinti WHERE) és a guard minden elágazását közvetlenül, mock-olt prisma felett teszteli.
import { describe, test, expect, vi, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  userFindUnique: vi.fn(),
  userFindMany: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getSession: mocks.getSession }))

vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: mocks.userFindUnique, findMany: mocks.userFindMany },
  },
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _body: body, _status: init?.status ?? 200 }),
  },
}))

import { isPartnerAdmin, getOrgLocations, getOrgScopeUserIds, requirePartnerAdminApi } from '../../lib/partnerAdmin'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('isPartnerAdmin', () => {
  test('undefined/null user → false', () => {
    expect(isPartnerAdmin(undefined)).toBe(false)
    expect(isPartnerAdmin(null)).toBe(false)
  })

  test('partnerAdminGrantedAt: null → false (nincs jogosultság)', () => {
    expect(isPartnerAdmin({ partnerAdminGrantedAt: null })).toBe(false)
  })

  test('partnerAdminGrantedAt: Date → true (aktív jogosultság)', () => {
    expect(isPartnerAdmin({ partnerAdminGrantedAt: new Date() })).toBe(true)
  })
})

describe('getOrgLocations — a tenant-izoláció alapja (parentOrgId szűrés)', () => {
  test('a where-feltétel a hívó orgHeadId-jára szűr parentOrgId szerint, NEM id szerint', async () => {
    mocks.userFindMany.mockResolvedValue([
      { id: 'loc1', email: 'l1@x.hu', name: 'L1', company: null, createdAt: new Date(), deactivatedAt: null },
    ])
    await getOrgLocations('head1')
    // Kódhiba, amit ez elkap: ha valaki véletlenül `where: { id: orgHeadId }`-re
    // vagy más mezőre cserélné a szűrést, ez a teszt buknia — a fenti aggregáló
    // fogyasztók (telephelyek/munkatarsak/riportok oldalak) mind mockolják ezt a
    // függvényt, tehát ott a regresszió észrevétlen maradna.
    expect(mocks.userFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { parentOrgId: 'head1' },
    }))
  })

  test('a visszaadott lista pontosan a prisma találat (passthrough)', async () => {
    const rows = [{ id: 'loc1', email: 'l1@x.hu', name: 'L1', company: 'L1 Kft', createdAt: new Date(), deactivatedAt: null }]
    mocks.userFindMany.mockResolvedValue(rows)
    const result = await getOrgLocations('head1')
    expect(result).toBe(rows)
  })

  test('nincs telephely a szervezetben → üres tömb (nem null/undefined, nem dob hibát)', async () => {
    mocks.userFindMany.mockResolvedValue([])
    const result = await getOrgLocations('head1')
    expect(result).toEqual([])
  })
})

describe('getOrgScopeUserIds — aggregált lekérdezések hatóköre (felvételek/időpontok/számlák szűrése)', () => {
  test('tartalmazza a szervezet-fej saját id-ját ÉS a telephelyeket', async () => {
    mocks.userFindMany.mockResolvedValue([{ id: 'loc1' }, { id: 'loc2' }])
    const scope = await getOrgScopeUserIds('head1')
    expect(scope).toEqual(['head1', 'loc1', 'loc2'])
  })

  test('üres szervezet esetén is tartalmazza legalább a head id-t — NEM üres tömb. ' +
    'Kódhiba, amit elkapna: ha valaki elfelejtené az orgHeadId-t is beleszórni a tömbbe, ' +
    'a szervezet-fej SAJÁT adatai (felvételek/időpontok/számlák) kiesnének a riportokból és a munkatárs-scope-ból.', async () => {
    mocks.userFindMany.mockResolvedValue([])
    const scope = await getOrgScopeUserIds('head1')
    expect(scope).toEqual(['head1'])
  })
})

describe('requirePartnerAdminApi — minden szervezet/** API-végpont közös guardja', () => {
  test('401, ha nincs session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const guard = await requirePartnerAdminApi()
    expect('error' in guard).toBe(true)
    if ('error' in guard) expect((guard.error as any)._status).toBe(401)
  })

  test('403, ha a session userId-jához nincs user (törölt fiók)', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'ghost' })
    mocks.userFindUnique.mockResolvedValue(null)
    const guard = await requirePartnerAdminApi()
    expect('error' in guard).toBe(true)
    if ('error' in guard) expect((guard.error as any)._status).toBe(403)
  })

  test('403, ha a fiók DEAKTIVÁLT, még akkor is, ha egyébként aktív partner admin OWNER — ' +
    'ÚJ, korábban egyik szervezet/** security-teszt-fájlban sem lefedett elágazás. ' +
    'Kódhiba, amit elkapna: ha a `user.deactivatedAt ||` feltétel kikerülne a guard || láncából, ' +
    'egy deaktivált (pl. leállított/banned) reseller fiók továbbra is elérné az ÖSSZES ' +
    'szervezet/** végpontot (telephely-meghívó, leválasztás, munkatárs deaktiválás/reaktiválás).', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'head1' })
    mocks.userFindUnique.mockResolvedValue({
      id: 'head1', email: 'head@org.hu', role: 'OWNER',
      partnerAdminGrantedAt: new Date(), deactivatedAt: new Date(),
    })
    const guard = await requirePartnerAdminApi()
    expect('error' in guard).toBe(true)
    if ('error' in guard) expect((guard.error as any)._status).toBe(403)
  })

  test('403, ha OWNER, de nincs partnerAdminGrantedAt', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'head1' })
    mocks.userFindUnique.mockResolvedValue({
      id: 'head1', email: 'head@org.hu', role: 'OWNER',
      partnerAdminGrantedAt: null, deactivatedAt: null,
    })
    const guard = await requirePartnerAdminApi()
    expect('error' in guard).toBe(true)
    if ('error' in guard) expect((guard.error as any)._status).toBe(403)
  })

  test('403, ha a szerep nem OWNER (pl. MECHANIC), még ha volna is partnerAdminGrantedAt', async () => {
    mocks.getSession.mockResolvedValue({ userId: 'staff1' })
    mocks.userFindUnique.mockResolvedValue({
      id: 'staff1', email: 'staff@org.hu', role: 'MECHANIC',
      partnerAdminGrantedAt: new Date(), deactivatedAt: null,
    })
    const guard = await requirePartnerAdminApi()
    expect('error' in guard).toBe(true)
    if ('error' in guard) expect((guard.error as any)._status).toBe(403)
  })

  test('happy path: aktív, nem deaktivált, OWNER + partner admin → { user } adatokkal', async () => {
    const record = {
      id: 'head1', email: 'head@org.hu', role: 'OWNER',
      partnerAdminGrantedAt: new Date(), deactivatedAt: null,
    }
    mocks.getSession.mockResolvedValue({ userId: 'head1' })
    mocks.userFindUnique.mockResolvedValue(record)
    const guard = await requirePartnerAdminApi()
    expect('user' in guard).toBe(true)
    if ('user' in guard) expect(guard.user).toEqual(record)
  })
})
