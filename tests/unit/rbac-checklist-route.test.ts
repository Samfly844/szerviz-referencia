import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({ authorize: vi.fn() }))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/prisma', () => ({ default: { checklistTemplate: { findMany: vi.fn(), create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() } } }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/plan', () => ({ getSubscription: vi.fn(), isFeatureEnabled: vi.fn(() => true) }))
vi.mock('@/lib/schemas', () => ({ ChecklistTemplateSchema: { safeParse: vi.fn(() => ({ success: false })), partial: vi.fn(() => ({ safeParse: vi.fn(() => ({ success: false })) })) } }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/checklist-templates/route'
import { PATCH, DELETE } from '../../app/api/checklist-templates/[id]/route'

const asJson = (r: unknown) => r as { _json: Record<string, unknown>; _status: number }
const makeReq = (body: unknown = {}) =>
  ({ headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as Request
const makeParams = (id = 'tmpl-1') =>
  ({ params: Promise.resolve({ id }) }) as unknown as { params: Promise<{ id: string }> }

beforeEach(() => { vi.clearAllMocks() })

describe('checklist-templates POST — settings:manage gate', () => {
  test('tiltott szerep → 403, action helyes', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await POST(makeReq({}) as never))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })

  test('bejelentkezetlen → 401', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 401, error: 'Nincs bejelentkezve' })
    const res = asJson(await POST(makeReq({}) as never))
    expect(res._status).toBe(401)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })
})

describe('checklist-templates/[id] PATCH — settings:manage gate', () => {
  test('tiltott szerep → 403, action helyes', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await PATCH(makeReq({}) as never, makeParams()))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })

  test('bejelentkezetlen → 401', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 401, error: 'Nincs bejelentkezve' })
    const res = asJson(await PATCH(makeReq({}) as never, makeParams()))
    expect(res._status).toBe(401)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })
})

describe('checklist-templates/[id] DELETE — settings:manage gate', () => {
  test('tiltott szerep → 403, action helyes', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 403, error: 'Nincs jogosultság' })
    const res = asJson(await DELETE(makeReq() as never, makeParams()))
    expect(res._status).toBe(403)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })

  test('bejelentkezetlen → 401', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, status: 401, error: 'Nincs bejelentkezve' })
    const res = asJson(await DELETE(makeReq() as never, makeParams()))
    expect(res._status).toBe(401)
    expect(mocks.authorize).toHaveBeenCalledWith('settings:manage')
  })
})
