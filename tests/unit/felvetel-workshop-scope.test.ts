import { vi, describe, test, expect, beforeEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(() => Promise.resolve({ ok: true, session: { userId: 'emp-9', email: 'rita@x.hu', role: 'RECEPTIONIST', workshopId: 'owner-1' } })),
  getWorkshopUserId: vi.fn(() => 'owner-1'),
  getSubscription: vi.fn(() => Promise.resolve({ isActive: true, plan: 'PRO' })),
  canAccess: vi.fn(() => true), canExceed: vi.fn(() => true), getPlanLimits: vi.fn(() => ({ videosPerMonth: 100, storageGB: 50 })),
  getWorkshopUsage: vi.fn(() => Promise.resolve({ videos: 0, storageGB: 0 })),
  creatorStamp: vi.fn(() => Promise.resolve({ createdById: 'emp-9', createdByName: 'Recepciós Rita' })),
  felvFindFirst: vi.fn(() => Promise.resolve(null)),
  felvCreate: vi.fn(() => Promise.resolve({ id: 'f1' })),
}))
vi.mock('@/lib/authorize', () => ({ authorize: mocks.authorize }))
vi.mock('@/lib/workshop', () => ({ getWorkshopUserId: mocks.getWorkshopUserId }))
vi.mock('@/lib/plan', () => ({ getSubscription: mocks.getSubscription, canAccess: mocks.canAccess, canExceed: mocks.canExceed, getPlanLimits: mocks.getPlanLimits }))
vi.mock('@/lib/usage', () => ({ getWorkshopUsage: mocks.getWorkshopUsage }))
vi.mock('@/lib/attribution', () => ({ creatorStamp: mocks.creatorStamp }))
vi.mock('@/lib/observability/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/observability/opentelemetry', () => ({ getLatencyMs: () => 1, resolveTraceId: () => 't1' }))
vi.mock('@/lib/r2', () => ({ r2: { send: vi.fn(() => Promise.resolve({ ContentLength: 1048576 })) }, R2_BUCKET: 'b', R2_PUBLIC_URL: 'https://r2.example' }))
vi.mock('@/lib/uploads', () => ({ ALLOWED_EXTENSIONS: new Set(['jpg']), MAX_UPLOAD_BYTES: 9e9, MAX_UPLOAD_MB: 100, extToTipus: () => 'kep' }))
vi.mock('@/lib/prisma', () => ({ default: { felvetel: { findFirst: mocks.felvFindFirst, create: mocks.felvCreate }, auto: { findFirst: vi.fn() } } }))
vi.mock('next/server', () => ({
  NextRequest: class {},
  NextResponse: { json: (b: unknown, i?: { status?: number }) => ({ _json: b, _status: i?.status ?? 200 }) },
}))

import { POST } from '../../app/api/felvetelek/route'
const jsonReq = (body: unknown) => ({
  headers: new Headers({ 'content-type': 'application/json' }),
  json: () => Promise.resolve(body),
}) as unknown as never

beforeEach(() => { vi.clearAllMocks() })

test('felvétel create: userId=ownerId, createdById/Name, fájl uploadedBy taggel', async () => {
  await POST(jsonReq({ rendszam: 'ABC123', fajlok: [{ public_id: 'uploads/emp-9/x.jpg', url: 'https://r2.example/uploads/emp-9/x.jpg', tipus: 'kep' }] }))
  expect(mocks.felvCreate).toHaveBeenCalledTimes(1)
  const data = (mocks.felvCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data
  expect(data.userId).toBe('owner-1')
  expect(data.createdById).toBe('emp-9')
  expect(data.createdByName).toBe('Recepciós Rita')
  const fajlok = JSON.parse(data.fajlok as string)
  expect(fajlok[0].uploadedById).toBe('emp-9')
  expect(fajlok[0].uploadedByName).toBe('Recepciós Rita')
})
