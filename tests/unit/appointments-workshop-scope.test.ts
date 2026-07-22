import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  getWorkshopUserId: vi.fn(() => 'owner-1'),
  getSubscription: vi.fn(() => Promise.resolve({ isActive: true, plan: 'PRO' })),
  canAccess: vi.fn(() => true),
  creatorStamp: vi.fn(() => Promise.resolve({ createdById: 'emp-9', createdByName: 'Recepciós Rita' })),
  apptCreate: vi.fn(() => Promise.resolve({ id: 'a1' })),
  userFindUnique: vi.fn(() => Promise.resolve({ name: 'Tulaj', company: 'Műhely', phone: null })),
}))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/plan', () => ({ getSubscription: mocks.getSubscription, canAccess: mocks.canAccess }))
vi.mock('@/lib/attribution', () => ({ creatorStamp: mocks.creatorStamp }))
vi.mock('@/lib/email', () => ({ sendAppointmentConfirmationEmail: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ default: {
  appointment: { create: mocks.apptCreate },
  user: { findUnique: mocks.userFindUnique },
  serviceType: { findFirst: vi.fn() }, auto: { findFirst: vi.fn() }, lift: { findFirst: vi.fn() },
} }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/appointments/route'
const makeReq = (body: unknown) => ({ headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as never

beforeEach(() => { vi.clearAllMocks() })

test('create: userId=ownerId ÉS createdById/Name a rögzítőé', async () => {
  mocks.authorize.mockResolvedValue({ ok: true, session: { userId: 'emp-9', email: 'rita@x.hu', role: 'RECEPTIONIST', workshopId: 'owner-1' } })
  await POST(makeReq({ datum: '2026-07-01T08:00:00.000Z', ugyfelNev: 'Teszt', idotartamPerc: 60 }))
  expect(mocks.apptCreate).toHaveBeenCalledTimes(1)
  const data = (mocks.apptCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data
  expect(data.userId).toBe('owner-1')
  expect(data.createdById).toBe('emp-9')
  expect(data.createdByName).toBe('Recepciós Rita')
})
