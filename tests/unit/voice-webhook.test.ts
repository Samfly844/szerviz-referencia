import { vi, describe, test, expect, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Mockok (hoisted) — minden import előtt
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  voiceConfigFindUnique: vi.fn(),
  voiceCallFindUnique: vi.fn().mockResolvedValue(null),
  voiceCallUpdateMany: vi.fn().mockResolvedValue({}),
  voiceCallUpsert: vi.fn().mockResolvedValue({}),
  appointmentCreate: vi.fn().mockResolvedValue({ id: 'appt-1' }),
  appointmentFindMany: vi.fn().mockResolvedValue([]),
  workingHoursFindUnique: vi.fn().mockResolvedValue(null),
  liftFindMany: vi.fn().mockResolvedValue([]),
  getSubscription: vi.fn().mockResolvedValue({ isActive: true }),
  isFeatureEnabled: vi.fn().mockReturnValue(true),
  audit: vi.fn(),
}))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))

vi.mock('@/lib/prisma', () => ({
  default: {
    voiceConfig: { findUnique: mocks.voiceConfigFindUnique },
    voiceCall: {
      findUnique: mocks.voiceCallFindUnique,
      updateMany: mocks.voiceCallUpdateMany,
      upsert: mocks.voiceCallUpsert,
    },
    appointment: { create: mocks.appointmentCreate, findMany: mocks.appointmentFindMany },
    workingHours: { findUnique: mocks.workingHoursFindUnique },
    lift: { findMany: mocks.liftFindMany },
  },
}))

vi.mock('@/lib/plan', () => ({
  getSubscription: mocks.getSubscription,
  isFeatureEnabled: mocks.isFeatureEnabled,
}))

vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ _body: body, _status: init?.status ?? 200 }),
  },
}))

import { POST } from '@/app/api/voice/webhook/route'
import { verifyVapiSecret, parseToolArgs } from '@/lib/voice'

const SECRET = 'test-secret-1234567890'

type FakeRes = { _body: any; _status: number }

function makeReq(secret: string | null, body: unknown) {
  return {
    headers: { get: (k: string) => (k === 'x-vapi-secret' ? secret : null) },
    json: async () => body,
  } as any
}

beforeEach(() => {
  process.env.VOICE_VAPI_SERVER_SECRET = SECRET
  mocks.voiceConfigFindUnique.mockReset()
  mocks.voiceConfigFindUnique.mockResolvedValue({ userId: 'owner-1', enabled: true, vapiPhoneNumberId: 'pn_1' })
  mocks.voiceCallFindUnique.mockReset()
  mocks.voiceCallFindUnique.mockResolvedValue(null)
  mocks.voiceCallUpdateMany.mockClear()
  mocks.voiceCallUpsert.mockClear()
  mocks.appointmentFindMany.mockClear()
  mocks.appointmentFindMany.mockResolvedValue([])
  mocks.workingHoursFindUnique.mockReset()
  mocks.workingHoursFindUnique.mockResolvedValue(null)
  mocks.liftFindMany.mockClear()
  mocks.liftFindMany.mockResolvedValue([])
  mocks.getSubscription.mockResolvedValue({ isActive: true })
  mocks.isFeatureEnabled.mockReturnValue(true)
  mocks.appointmentCreate.mockReset()
  mocks.appointmentCreate.mockResolvedValue({ id: 'appt-1' })
  mocks.audit.mockClear()
})

// ---------------------------------------------------------------------------
// Tiszta segédek
// ---------------------------------------------------------------------------
describe('verifyVapiSecret', () => {
  test('egyező titok → true', () => expect(verifyVapiSecret('abc', 'abc')).toBe(true))
  test('eltérő titok → false', () => expect(verifyVapiSecret('abc', 'abd')).toBe(false))
  test('eltérő hossz nem dob → false', () => expect(verifyVapiSecret('ab', 'abc')).toBe(false))
  test('üres/null → false', () => {
    expect(verifyVapiSecret('', 'abc')).toBe(false)
    expect(verifyVapiSecret(null, 'abc')).toBe(false)
    expect(verifyVapiSecret('abc', undefined)).toBe(false)
  })
})

describe('parseToolArgs', () => {
  test('JSON-string → objektum', () => expect(parseToolArgs('{"a":1}')).toEqual({ a: 1 }))
  test('objektum → változatlan', () => expect(parseToolArgs({ a: 1 })).toEqual({ a: 1 }))
  test('rossz string → {}', () => expect(parseToolArgs('nem-json')).toEqual({}))
  test('undefined → {}', () => expect(parseToolArgs(undefined)).toEqual({}))
})

// ---------------------------------------------------------------------------
// Route: biztonsági kapuk
// ---------------------------------------------------------------------------
describe('POST /api/voice/webhook — kapuk', () => {
  test('rossz x-vapi-secret → 401', async () => {
    const res = (await POST(makeReq('rossz', { message: { type: 'status-update' } }))) as unknown as FakeRes
    expect(res._status).toBe(401)
    expect(mocks.voiceConfigFindUnique).not.toHaveBeenCalled()
  })

  test('ismeretlen/kikapcsolt szám → 204', async () => {
    mocks.voiceConfigFindUnique.mockResolvedValue(null)
    const res = (await POST(makeReq(SECRET, {
      message: { type: 'status-update', phoneNumber: { id: 'pn_unknown' }, call: { id: 'c1' } },
    }))) as unknown as FakeRes
    expect(res._status).toBe(204)
    expect(mocks.voiceCallUpdateMany).not.toHaveBeenCalled()
  })

  test('nem-Enterprise (ai_modules tiltva) → 204', async () => {
    mocks.isFeatureEnabled.mockReturnValue(false)
    const res = (await POST(makeReq(SECRET, {
      message: { type: 'status-update', phoneNumber: { id: 'pn_1' }, call: { id: 'c1' } },
    }))) as unknown as FakeRes
    expect(res._status).toBe(204)
    expect(mocks.voiceCallUpdateMany).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Route: tool-call kiszolgálás + end-of-call
// ---------------------------------------------------------------------------
describe('POST /api/voice/webhook — események', () => {
  test('bookAppointment tool → owner-scope foglalás + szinkron result', async () => {
    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'tool-calls',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-1' },
        toolCallList: [{
          id: 'tc-1',
          function: {
            name: 'bookAppointment',
            arguments: JSON.stringify({ name: 'Teszt Elek', phone: '+36301234567', datetime: '2026-07-01T10:00:00.000Z' }),
          },
        }],
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    expect(res._body.results[0].toolCallId).toBe('tc-1')
    expect(res._body.results[0].result).toContain('lefoglaltam')
    // Owner-scope: a foglalás a feloldott ownerId-re és a meglévő Appointment-be megy.
    expect(mocks.appointmentCreate).toHaveBeenCalledTimes(1)
    expect(mocks.appointmentCreate.mock.calls[0][0].data).toMatchObject({
      userId: 'owner-1',
      statusz: 'foglalt',
      createdByName: 'Voice AI',
    })
  })

  test('bookAppointment tool → már lefoglalt hívásra nem foglal duplán (idempotencia)', async () => {
    mocks.voiceCallFindUnique.mockResolvedValue({ userId: 'owner-1', appointmentId: 'appt-existing' })

    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'tool-calls',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-1' },
        toolCallList: [{
          id: 'tc-1',
          function: {
            name: 'bookAppointment',
            arguments: JSON.stringify({ name: 'Teszt Elek', datetime: '2026-07-01T10:00:00.000Z' }),
          },
        }],
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    expect(res._body.results[0].result).toContain('már lefoglaltam')
    expect(mocks.appointmentCreate).not.toHaveBeenCalled()
  })

  test('bookAppointment tool → más owner-hez tartozó vapiCallId ütközésnél nem foglal', async () => {
    mocks.voiceCallFindUnique.mockResolvedValue({ userId: 'other-owner', appointmentId: null })

    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'tool-calls',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-1' },
        toolCallList: [{
          id: 'tc-1',
          function: {
            name: 'bookAppointment',
            arguments: JSON.stringify({ name: 'Teszt Elek', datetime: '2026-07-01T10:00:00.000Z' }),
          },
        }],
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    expect(mocks.appointmentCreate).not.toHaveBeenCalled()
  })

  test('checkAvailability tool → valódi WorkingHours-alapú slotokat ad, nem hardcode-olt listát', async () => {
    mocks.workingHoursFindUnique.mockResolvedValue({ kezdes: '09:00', vege: '11:00', slotPerc: 60, aktiv: true })
    mocks.liftFindMany.mockResolvedValue([{ id: 'lift-1' }])
    mocks.appointmentFindMany.mockResolvedValue([])

    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'tool-calls',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-3' },
        toolCallList: [{
          id: 'tc-3',
          function: { name: 'checkAvailability', arguments: JSON.stringify({ date: '2026-07-01' }) },
        }],
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    // 09:00-11:00 nyitvatartás, 60 perces sáv → csak "9 óra" és "10 óra" szabad,
    // a korábbi hardcode-olt [9,11,14,16] listából 11 és 14 óra ITT nem jelenhetne meg 11 után.
    expect(res._body.results[0].result).toContain('9 óra')
    expect(res._body.results[0].result).toContain('10 óra')
    // A lemondott-kizárás a lib/booking.ts getDayAvailability where-jében történik —
    // ellenőrizzük, hogy a foglalt-lekérdezés valóban ezt a szűrést használja.
    expect(mocks.appointmentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ statusz: { not: 'lemondott' } }) }),
    )
  })

  test('end-of-call-report → idempotens VoiceCall upsert', async () => {
    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'end-of-call-report',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-2', customer: { number: '+36301234567' } },
        endedReason: 'customer-ended-call',
        analysis: { structuredData: { outcome: 'booked' } },
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    expect(mocks.voiceCallUpsert).toHaveBeenCalledTimes(1)
    expect(mocks.voiceCallUpsert.mock.calls[0][0].where).toEqual({ vapiCallId: 'call-2' })
    expect(mocks.voiceCallUpsert.mock.calls[0][0].create).toMatchObject({ userId: 'owner-1', direction: 'inbound' })
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  // TIV-3 (ws2-coverage-audit.md, MEDIUM): más owner-hez tartozó vapiCallId
  // felülírási kísérlete a megosztott Vapi-secret birtokában — eddig csak console.error.
  test('end-of-call-report → más owner vapiCallId-jára TENANT_ISOLATION_VIOLATION audit, upsert NEM fut', async () => {
    mocks.voiceCallFindUnique.mockResolvedValue({ userId: 'other-owner' })

    const res = (await POST(makeReq(SECRET, {
      message: {
        type: 'end-of-call-report',
        phoneNumber: { id: 'pn_1' },
        call: { id: 'call-owned-by-other', customer: { number: '+36301234567' } },
      },
    }))) as unknown as FakeRes

    expect(res._status).toBe(200)
    expect(res._body).toEqual({ ok: false })
    expect(mocks.voiceCallUpsert).not.toHaveBeenCalled()
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'TENANT_ISOLATION_VIOLATION',
      entity: 'SecurityEvent',
      userId: 'other-owner',
      entityId: 'call-owned-by-other',
      details: expect.objectContaining({ attemptedAction: 'voice_webhook:end_of_call_report', attemptedOwnerId: 'owner-1', actualOwnerId: 'other-owner' }),
    }))
  })
})
