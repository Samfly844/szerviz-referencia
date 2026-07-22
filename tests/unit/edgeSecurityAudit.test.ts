import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'
import {
  isFirstBreachInWindow, buildJwtViolationPayload, buildRateLimitBreachPayload, relayAudit,
} from '../../lib/edgeSecurityAudit'

// RLB-C1 / JWT-2 (ws2-coverage-audit.md): a middleware (Edge runtime) audit-relay
// segédfüggvényei — pure logic, mock nélkül tesztelhető (Karpathy-guideline).
describe('isFirstBreachInWindow', () => {
  test('pontosan a limit+1-edik kérésnél true (a betörés pillanata)', () => {
    expect(isFirstBreachInWindow(11, 10)).toBe(true)
  })
  test('a limit alatt/alatta false', () => {
    expect(isFirstBreachInWindow(10, 10)).toBe(false)
    expect(isFirstBreachInWindow(5, 10)).toBe(false)
  })
  test('a limit+2, +3... (ismételt blokkolt kérések ugyanabban az ablakban) false — ne tüzeljen minden kérésre', () => {
    expect(isFirstBreachInWindow(12, 10)).toBe(false)
    expect(isFirstBreachInWindow(500, 10)).toBe(false)
  })
})

describe('buildJwtViolationPayload / buildRateLimitBreachPayload', () => {
  test('JWT_VIOLATION payload tartalmazza a szükséges mezőket', () => {
    const p = buildJwtViolationPayload({
      context: 'middleware_dashboard', path: '/dashboard', ip: '1.2.3.4', userAgent: 'ua',
      reason: 'algorithm_tamper', tokenPrefix: 'eyJhbGciOiJIUzI1NiJ9',
    })
    expect(p.action).toBe('JWT_VIOLATION')
    expect(p.reason).toBe('algorithm_tamper')
  })
  test('RATE_LIMIT_BREACH payload tartalmazza a limitKey-t', () => {
    const p = buildRateLimitBreachPayload({
      context: 'middleware_global_rate_limit', path: '/api/felvetelek', ip: '1.2.3.4', userAgent: 'ua',
      limitKey: '1.2.3.4:/api/felvetelek',
    })
    expect(p.action).toBe('RATE_LIMIT_BREACH')
    expect(p.limitKey).toBe('1.2.3.4:/api/felvetelek')
  })
})

describe('relayAudit — fail-safe viselkedés', () => {
  const originalSecret = process.env.INTERNAL_AUDIT_SECRET
  const originalFetch = global.fetch

  afterEach(() => {
    process.env.INTERNAL_AUDIT_SECRET = originalSecret
    global.fetch = originalFetch
  })

  test('titok nélkül csendben kihagyja — NEM hív fetch-et', async () => {
    delete process.env.INTERNAL_AUDIT_SECRET
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch
    await relayAudit('https://example.com', buildRateLimitBreachPayload({
      context: 'x', path: '/api/x', ip: null, userAgent: null, limitKey: 'k',
    }))
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('titokkal a helyes header-rel hívja a relay route-ot', async () => {
    process.env.INTERNAL_AUDIT_SECRET = 'test-secret-value'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true })
    global.fetch = fetchSpy as unknown as typeof fetch
    await relayAudit('https://example.com', buildJwtViolationPayload({
      context: 'middleware_admin', path: '/admin', ip: '9.9.9.9', userAgent: 'ua',
      reason: 'invalid', tokenPrefix: 'abc',
    }))
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(url).toBe('https://example.com/api/internal/security-audit')
    expect((init.headers as Record<string, string>)['x-internal-audit-secret']).toBe('test-secret-value')
    expect(JSON.parse(init.body as string).action).toBe('JWT_VIOLATION')
  })

  test('fetch-hiba nem dob (best-effort, fire-and-forget)', async () => {
    process.env.INTERNAL_AUDIT_SECRET = 'test-secret-value'
    global.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch
    await expect(relayAudit('https://example.com', buildRateLimitBreachPayload({
      context: 'x', path: '/api/x', ip: null, userAgent: null, limitKey: 'k',
    }))).resolves.toBeUndefined()
  })
})
