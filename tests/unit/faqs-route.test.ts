import { vi, describe, test, expect, beforeEach } from 'vitest'

// Regresszió-védelem: a globális FAQ-tábla mutációi CSAK admin session-nel (SUPERADMIN)
// engedélyezettek. Korábban bármely belépett user írhatta (RBAC-rés).

const mocks = vi.hoisted(() => ({
  requireAdminApi: vi.fn(),
  faqCreate: vi.fn(),
  faqCount: vi.fn(),
  faqUpdate: vi.fn(),
  faqDelete: vi.fn(),
  audit: vi.fn(),
}))

vi.mock('@/lib/requireAdmin', () => ({ requireAdminApi: mocks.requireAdminApi }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/rateLimit', () => ({ getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/prisma', () => ({
  default: {
    faq: {
      create: mocks.faqCreate,
      count: mocks.faqCount,
      update: mocks.faqUpdate,
      delete: mocks.faqDelete,
    },
  },
}))
vi.mock('next/server', () => {
  class NextResponse {
    _json: unknown
    _status: number
    constructor(json: unknown, status: number) {
      this._json = json
      this._status = status
    }
    static json(body: unknown, init?: { status?: number }) {
      return new NextResponse(body, init?.status ?? 200)
    }
  }
  return { NextResponse }
})

import { NextResponse } from 'next/server'
import { POST } from '../../app/api/faqs/route'
import { PATCH, DELETE } from '../../app/api/faqs/[id]/route'

interface JsonResult {
  _json: { id?: string; error?: string }
  _status: number
}
const asJson = (res: unknown): JsonResult => res as JsonResult

function makeReq(body: unknown) {
  return { json: () => Promise.resolve(body), headers: { get: () => null } } as unknown as Request
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const denied = () => NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 401 })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAdminApi.mockResolvedValue({ userId: 'admin1', email: 'admin@x.hu' })
  mocks.faqCount.mockResolvedValue(0)
  mocks.faqCreate.mockResolvedValue({ id: 'f1' })
  mocks.faqUpdate.mockResolvedValue({ id: 'f1' })
  mocks.faqDelete.mockResolvedValue({ id: 'f1' })
})

describe('POST /api/faqs (admin-only)', () => {
  test('401 admin session nélkül, nincs create', async () => {
    mocks.requireAdminApi.mockResolvedValue(denied())
    expect(asJson(await POST(makeReq({ kerdes: 'K', valasz: 'V' })))._status).toBe(401)
    expect(mocks.faqCreate).not.toHaveBeenCalled()
  })

  test('400, ha a body érvénytelen (üres kérdés)', async () => {
    expect(asJson(await POST(makeReq({ kerdes: '', valasz: 'V' })))._status).toBe(400)
    expect(mocks.faqCreate).not.toHaveBeenCalled()
  })

  test('admin session-nel létrehoz és auditál', async () => {
    const res = asJson(await POST(makeReq({ kerdes: 'K', valasz: 'V' })))
    expect(res._status).toBe(200)
    expect(mocks.faqCreate).toHaveBeenCalledTimes(1)
    expect(mocks.audit).toHaveBeenCalledTimes(1)
  })
})

describe('PATCH /api/faqs/[id] (admin-only)', () => {
  test('401 admin session nélkül, nincs update', async () => {
    mocks.requireAdminApi.mockResolvedValue(denied())
    expect(asJson(await PATCH(makeReq({ kerdes: 'K' }), params('f1')))._status).toBe(401)
    expect(mocks.faqUpdate).not.toHaveBeenCalled()
  })

  test('400, ha nincs módosítandó mező', async () => {
    expect(asJson(await PATCH(makeReq({}), params('f1')))._status).toBe(400)
    expect(mocks.faqUpdate).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/faqs/[id] (admin-only)', () => {
  test('401 admin session nélkül, nincs delete', async () => {
    mocks.requireAdminApi.mockResolvedValue(denied())
    expect(asJson(await DELETE(makeReq({}), params('f1')))._status).toBe(401)
    expect(mocks.faqDelete).not.toHaveBeenCalled()
  })

  test('admin session-nel töröl és auditál', async () => {
    const res = asJson(await DELETE(makeReq({}), params('f1')))
    expect(res._status).toBe(200)
    expect(mocks.faqDelete).toHaveBeenCalledTimes(1)
    expect(mocks.audit).toHaveBeenCalledTimes(1)
  })
})
