import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  getWorkshopUserId: vi.fn(),
  getSubscription: vi.fn(),
  isFeatureEnabled: vi.fn(),
  sendSms: vi.fn(),
  sendFelvetelReadyEmail: vi.fn(),
  buildFelvetelReadySms: vi.fn(() => 'uzenet'),
  felvetelFindUnique: vi.fn(),
  felvetelUpdate: vi.fn(),
  userFindUnique: vi.fn(),
  auditFn: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
// Egyedi workshop-id — a rateLimit globalis in-memory store-ja miatt (nehogy utkozzon mas teszttel).
// FONTOS: `mocks.getWorkshopUserId`-kent hozzaferheto (nem anonim fn), hogy egy dedikalt teszt
// bizonyithassa: a route SOHA nem hasznalja session.userId-t kozvetlenul a getSubscription hivasnal,
// csak a getWorkshopUserId visszateresi erteket (lasd a "MECHANIC szerepkor" teszt lentebb).
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/plan', () => ({
  getSubscription: mocks.getSubscription,
  isFeatureEnabled: mocks.isFeatureEnabled,
}))
vi.mock('@/lib/sms', () => ({
  sendSms: mocks.sendSms,
  buildFelvetelReadySms: mocks.buildFelvetelReadySms,
}))
vi.mock('@/lib/email', () => ({ sendFelvetelReadyEmail: mocks.sendFelvetelReadyEmail }))
vi.mock('@/lib/audit', () => ({ audit: mocks.auditFn }))
vi.mock('@/lib/observability/logger', () => ({ logger: { error: mocks.loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/prisma', () => ({
  default: {
    felvetel: { findUnique: mocks.felvetelFindUnique, update: mocks.felvetelUpdate },
    user: { findUnique: mocks.userFindUnique },
  },
}))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { PATCH } from '../../app/api/felvetelek/[id]/status/route'

const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = (statusz: string) =>
  ({ headers: new Headers(), json: () => Promise.resolve({ statusz }) }) as unknown as Request
const call = (statusz: string) =>
  PATCH(makeReq(statusz) as never, { params: Promise.resolve({ id: 'f1' }) } as never)

beforeEach(() => {
  vi.clearAllMocks()
  // A globalis rateLimit-store (lib/rateLimit.ts `globalThis.__rateLimitStore`) MODULSZINTEN
  // perzisztal a teszt-fajlon belul is (a `vi.clearAllMocks()` csak a vi.fn() mockokat nullazza,
  // a rateLimit sajat Map-jet NEM) — ha ezt nem toroljuk minden teszt elott, a korabbi tesztekben
  // (pl. a happy-path es a "sendSms DOB" teszt) mar elkoltott rate-limit-kontingens
  // atszivarogna a kulon dedikalt "rate-limit" tesztbe, es azt megbizhatatlanna/sorrend-fuggove
  // tenne. Egyedi workshop-id (29. bizonyitek) a MASIK teszt-fajlokkal valo utkozes ellen ved,
  // ez itt a fajlON BELULI izolaciohoz kell.
  ;(globalThis as unknown as { __rateLimitStore?: Map<string, unknown> }).__rateLimitStore?.clear()
  mocks.getWorkshopUserId.mockReturnValue('status-notif-test-workshop')
  mocks.authorize.mockResolvedValue({
    ok: true,
    session: { userId: 'status-notif-test-workshop', role: 'OWNER', email: 'o@example.com' },
  })
  mocks.felvetelFindUnique.mockResolvedValue({
    id: 'f1', statusz: 'javitas', ugyfelNev: 'Teszt Elek', ugyfelEmail: 'ugyfel@example.com',
    ugyfelTelefon: '+36201234567', rendszam: 'ABC-123',
  })
  mocks.felvetelUpdate.mockResolvedValue({
    id: 'f1', statusz: 'atveheto', ugyfelNev: 'Teszt Elek', ugyfelEmail: 'ugyfel@example.com',
    ugyfelTelefon: '+36201234567', rendszam: 'ABC-123',
  })
  mocks.userFindUnique.mockResolvedValue({ company: 'Teszt Szerviz Kft', name: 'Tulaj', email: 'o@example.com', phone: null })
  mocks.getSubscription.mockResolvedValue({ isActive: true, plan: 'PREMIUM' })
  mocks.isFeatureEnabled.mockReturnValue(true)
  mocks.sendSms.mockResolvedValue({ success: true, provider: 'none', skipped: true })
  mocks.sendFelvetelReadyEmail.mockResolvedValue({})
})

describe('PATCH status — atveheto ertesites (Enterprise)', () => {
  test('nem-kulcsallomas atmenet: nincs sms/email kiserlet', async () => {
    const res = asJson(await call('javitas'))
    expect(res._status).toBe(200)
    expect(mocks.sendSms).not.toHaveBeenCalled()
  })

  test('atveheto + PREMIUM + telefon van: sendSms meghivva', async () => {
    // ugyfelNev: null itt szandekos — igy egyutt bizonyitjuk a helyes 'to' cimzettet
    // ES a route 'Ugyfelunk' fallback-jet (route.ts: `updated.ugyfelNev || 'Ugyfelunk'`).
    mocks.felvetelUpdate.mockResolvedValue({
      id: 'f1', statusz: 'atveheto', ugyfelNev: null, ugyfelEmail: 'ugyfel@example.com',
      ugyfelTelefon: '+36201234567', rendszam: 'ABC-123',
    })
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendSms).toHaveBeenCalledTimes(1)
    expect(mocks.sendSms).toHaveBeenCalledWith({ to: '+36201234567', message: 'uzenet' })
    expect(mocks.buildFelvetelReadySms).toHaveBeenCalledWith({
      ugyfelNev: 'Ugyfelunk',
      rendszam: 'ABC-123',
      szervizNev: 'Teszt Szerviz Kft',
    })
    // Tenant-izolacio (Omega, 5. szakasz): getSubscription KIZAROLAG a workshop-ownerId-vel
    // hivhato, soha session.userId-vel — ez az assert bukna, ha az implementacio veletlenul
    // session.userId-t hasznalna a getWorkshopUserId visszateresi erteke helyett.
    expect(mocks.getSubscription).toHaveBeenCalledWith('status-notif-test-workshop')
  })

  test('MECHANIC szerepkor: getSubscription a workshop-owner ownerId-vel hivodik, nem a mechanic sajat userId-javal', async () => {
    // Kulon session.userId, hogy a teszt ERTELMESEN megbukjon, ha a route valaha
    // session.userId-t hasznalna ownerId helyett (9/10. bizonyitek, 5. szakasz Omega-pont).
    mocks.authorize.mockResolvedValue({
      ok: true,
      session: { userId: 'mechanic-own-id-999', role: 'MECHANIC', email: 'm@example.com' },
    })
    mocks.getWorkshopUserId.mockReturnValue('status-notif-test-workshop')
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.getSubscription).toHaveBeenCalledWith('status-notif-test-workshop')
    expect(mocks.getSubscription).not.toHaveBeenCalledWith('mechanic-own-id-999')
  })

  test('atveheto + NEM PREMIUM: nincs sendSms', async () => {
    mocks.isFeatureEnabled.mockReturnValue(false)
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendSms).not.toHaveBeenCalled()
  })

  test('atveheto + PREMIUM, de getSubscription DOB: a PATCH akkor is 200', async () => {
    mocks.getSubscription.mockRejectedValue(new Error('db timeout'))
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
  })

  test('atveheto + PREMIUM, de sendSms DOB: a PATCH akkor is 200 (best-effort)', async () => {
    mocks.sendSms.mockRejectedValue(new Error('twilio network error'))
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
  })

  test('rate-limit: 21. probalkozas is best-effort skip, PATCH tovabbra is 200', async () => {
    for (let i = 0; i < 25; i++) {
      const res = asJson(await call('atveheto'))
      expect(res._status).toBe(200)
    }
    // A rateLimit() determinisztikus (lib/rateLimit.ts): max=20 mellett pontosan
    // az elso 20 hivas engedelyezett, igy a sendSms hivasszamnak PONTOSAN 20-nak kell lennie.
    expect(mocks.sendSms.mock.calls.length).toBe(20)
  })

  test('atveheto + PREMIUM + email van: sendFelvetelReadyEmail meghivva', async () => {
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendFelvetelReadyEmail).toHaveBeenCalledTimes(1)
    expect(mocks.sendFelvetelReadyEmail).toHaveBeenCalledWith({
      to: 'ugyfel@example.com',
      rendszam: 'ABC-123',
      ugyfelNev: 'Teszt Elek',
      szervizNev: 'Teszt Szerviz Kft',
      keszito: { email: 'o@example.com', phone: null, name: 'Tulaj' },
    })
  })

  test('atveheto + PREMIUM, de sendFelvetelReadyEmail DOB (pl. Resend halozati hiba): PATCH meg is 200', async () => {
    mocks.sendFelvetelReadyEmail.mockRejectedValue(new Error('resend network error'))
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
  })

  test('nincs ugyfelEmail: nincs email-kiserlet, de az SMS-ag fut', async () => {
    mocks.felvetelUpdate.mockResolvedValue({
      id: 'f1', statusz: 'atveheto', ugyfelNev: 'Teszt Elek', ugyfelEmail: null,
      ugyfelTelefon: '+36201234567', rendszam: 'ABC-123',
    })
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendFelvetelReadyEmail).not.toHaveBeenCalled()
    expect(mocks.sendSms).toHaveBeenCalledTimes(1)
  })

  test('nincs ugyfelTelefon: nincs sms-kiserlet, de az email-ag fut', async () => {
    // Szimmetrikus par az elozo teszthez — a ket csatorna EGYMASTOL fuggetlenul,
    // kulon feltetellel (updated.ugyfelTelefon / updated.ugyfelEmail) inditando.
    mocks.felvetelUpdate.mockResolvedValue({
      id: 'f1', statusz: 'atveheto', ugyfelNev: 'Teszt Elek', ugyfelEmail: 'ugyfel@example.com',
      ugyfelTelefon: null, rendszam: 'ABC-123',
    })
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendSms).not.toHaveBeenCalled()
    expect(mocks.sendFelvetelReadyEmail).toHaveBeenCalledTimes(1)
  })

  test('atveheto + PREMIUM, de prisma.user.findUnique (owner lookup) DOB: a PATCH akkor is 200', async () => {
    mocks.userFindUnique.mockRejectedValue(new Error('db error'))
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.sendSms).not.toHaveBeenCalled()
    expect(mocks.sendFelvetelReadyEmail).not.toHaveBeenCalled()
  })

  test('logger.error whitelist: hiba-agon KIZAROLAG a felvetelId/toStatus/error mezok kerulnek naplozasra (nem a teljes updated/existing objektum)', async () => {
    mocks.sendSms.mockRejectedValue(new Error('twilio network error'))
    const res = asJson(await call('atveheto'))
    expect(res._status).toBe(200)
    expect(mocks.loggerError).toHaveBeenCalledTimes(1)
    const [message, context] = mocks.loggerError.mock.calls[0]
    expect(message).toBe('felvetel.status_notification_failed')
    expect(Object.keys(context as object)).toEqual(['felvetelId', 'toStatus', 'error'])
    expect(context).toEqual({ felvetelId: 'f1', toStatus: 'atveheto', error: 'twilio network error' })
  })
})
