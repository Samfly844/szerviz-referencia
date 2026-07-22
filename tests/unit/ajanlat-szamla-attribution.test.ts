import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(() => Promise.resolve({ ok: true, session: { userId: 'emp-9', email: 'rita@x.hu', role: 'RECEPTIONIST', workshopId: 'owner-1' } })),
  getWorkshopUserId: vi.fn(() => 'owner-1'),
  creatorStamp: vi.fn(() => Promise.resolve({ createdById: 'emp-9', createdByName: 'Recepciós Rita' })),
  featureGuard: vi.fn(() => Promise.resolve(null)),
  ajanlatCreate: vi.fn(() => Promise.resolve({ id: 'aj1' })),
  audit: vi.fn(),
}))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId, canManageBilling: () => true }))
vi.mock('@/lib/attribution', () => ({ creatorStamp: mocks.creatorStamp }))
vi.mock('@/lib/featureGuard', () => ({ featureGuard: mocks.featureGuard }))
vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('@/lib/rateLimit', () => ({ getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/session', () => ({ getSession: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ default: { ajanlat: { create: mocks.ajanlatCreate }, felvetel: { findFirst: vi.fn() }, auto: { findFirst: vi.fn() } } }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/ajanlatok/route'
const req = (body: unknown) => ({ headers: new Headers(), json: () => Promise.resolve(body), url: 'http://x/api/ajanlatok' }) as unknown as never

beforeEach(() => { vi.clearAllMocks() })

test('ajánlat create: createdById/Name a rögzítőé, userId marad ownerId', async () => {
  await POST(req({ ugyfelNev: 'Teszt', tetelek: [{ megnevezes: 'munka', mennyiseg: 1, nettoAr: 1000 }] }))
  expect(mocks.ajanlatCreate).toHaveBeenCalledTimes(1)
  const data = (mocks.ajanlatCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data
  expect(data.userId).toBe('owner-1')
  expect(data.createdById).toBe('emp-9')
  expect(data.createdByName).toBe('Recepciós Rita')
})
