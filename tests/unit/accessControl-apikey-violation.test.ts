import { vi, describe, test, expect, beforeEach } from 'vitest'

// 1.3.1 kiegészítés (ws2-coverage-audit.md, MEDIUM): resolveMobileUser() érvénytelen/lejárt/
// visszavont API-kulcsa a JWT_VIOLATION mobil-oldali analógja volt, de eddig néma maradt.
// Új AuditAction: API_KEY_VIOLATION.
const mocks = vi.hoisted(() => ({
  audit: vi.fn(),
  headers: vi.fn(),
  apiTokenFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  hashApiToken: vi.fn((t: string) => `hash:${t}`),
}))

vi.mock('@/lib/audit', () => ({ audit: mocks.audit }))
vi.mock('next/headers', () => ({ headers: mocks.headers }))
vi.mock('@/lib/apiTokens', () => ({ hashApiToken: mocks.hashApiToken }))
vi.mock('@/lib/plan', () => ({ getSubscription: vi.fn(), getPlanLimits: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  default: {
    apiToken: { findUnique: mocks.apiTokenFindUnique },
    user: { findUnique: mocks.userFindUnique },
  },
}))

import { resolveMobileUser } from '../../lib/accessControl'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.headers.mockResolvedValue(new Headers({ 'user-agent': 'vitest', 'fly-client-ip': '5.5.5.5' }))
})

describe('resolveMobileUser — API_KEY_VIOLATION audit', () => {
  test('hiányzó kulcs → 401, NINCS audit (nem támadási jel, csak "nincs bejelentkezve")', async () => {
    const res = await resolveMobileUser(null)
    expect(res.ok).toBe(false)
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  test('ismeretlen/hamis kulcs → 401 + API_KEY_VIOLATION audit (reason: unknown_key)', async () => {
    mocks.apiTokenFindUnique.mockResolvedValue(null)
    const res = await resolveMobileUser('fake-key')
    expect(res.ok).toBe(false)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'API_KEY_VIOLATION',
      entity: 'SecurityEvent',
      ip: '5.5.5.5',
      details: expect.objectContaining({ reason: 'unknown_key', context: 'mobile_api_key' }),
    }))
  })

  test('lejárt kulcs → 401 + audit (reason: expired)', async () => {
    mocks.apiTokenFindUnique.mockResolvedValue({
      userId: 'u1', expiresAt: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 100_000),
    })
    const res = await resolveMobileUser('expired-key')
    expect(res.ok).toBe(false)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      details: expect.objectContaining({ reason: 'expired' }),
    }))
  })

  test('jelszócsere utáni (revoke-olt) kulcs → 401 + audit (reason: revoked_by_password_change)', async () => {
    const createdAt = new Date('2026-01-01')
    mocks.apiTokenFindUnique.mockResolvedValue({ userId: 'u1', expiresAt: null, createdAt })
    mocks.userFindUnique.mockResolvedValue({ passwordChangedAt: new Date('2026-02-01') })
    const res = await resolveMobileUser('stale-key')
    expect(res.ok).toBe(false)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      details: expect.objectContaining({ reason: 'revoked_by_password_change' }),
    }))
  })

  test('audit() dobása NEM buktatja a válaszút (best-effort)', async () => {
    mocks.apiTokenFindUnique.mockResolvedValue(null)
    mocks.audit.mockRejectedValue(new Error('db down'))
    const res = await resolveMobileUser('fake-key')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(401)
  })
})
