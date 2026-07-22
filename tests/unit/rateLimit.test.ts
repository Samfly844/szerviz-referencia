import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'
import { rateLimit } from '../../lib/rateLimit'

// A limiter store-ja globális (globalThis.__rateLimitStore), tesztek között is él —
// ezért minden teszt saját, egyedi kulcsot használ, hogy ne szennyezzék egymást.
let keySeq = 0
function uniqueKey(prefix: string): string {
  return `test:${prefix}:${++keySeq}:${Math.random().toString(36).slice(2)}`
}

describe('lib/rateLimit — számláló-szemantika (F4)', () => {
  beforeEach(() => {
    // Determinisztikus idő: a retryAfterSec és az ablak-lejárat pontosan assertálható.
    vi.useFakeTimers()
    // E2E bypass biztosan kikapcsolva (csak '1' / 'true' aktiválná, de explicit ürítjük).
    vi.stubEnv('E2E_RATE_LIMIT_BYPASS', '')
    vi.stubEnv('E2E_DISABLE_RATE_LIMIT', '')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  test('limit alatt: max hívásig ok=true, remaining lépésenként csökken, retryAfterSec=0', () => {
    const key = uniqueKey('under')
    const r1 = rateLimit(key, 3, 60_000)
    const r2 = rateLimit(key, 3, 60_000)
    const r3 = rateLimit(key, 3, 60_000)
    expect(r1).toEqual({ ok: true, remaining: 2, retryAfterSec: 0 })
    expect(r2).toEqual({ ok: true, remaining: 1, retryAfterSec: 0 })
    expect(r3).toEqual({ ok: true, remaining: 0, retryAfterSec: 0 })
  })

  test('limiten túl: a (max+1). hívás ok=false, remaining=0, retryAfterSec az ablak maradéka', () => {
    const key = uniqueKey('over')
    for (let i = 0; i < 3; i++) {
      expect(rateLimit(key, 3, 60_000).ok).toBe(true)
    }
    // Azonos pillanatban (fake timer): a teljes 60 s ablak van hátra.
    const blocked = rateLimit(key, 3, 60_000)
    expect(blocked).toEqual({ ok: false, remaining: 0, retryAfterSec: 60 })
  })

  test('limiten túl, részben eltelt ablak: retryAfterSec a HÁTRALÉVŐ idő (felfelé kerekítve)', () => {
    const key = uniqueKey('partial')
    rateLimit(key, 1, 60_000) // ablak indul: resetAt = now + 60s
    vi.advanceTimersByTime(10_500) // 10.5 s eltelt → 49.5 s van hátra → ceil = 50
    const blocked = rateLimit(key, 1, 60_000)
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterSec).toBe(50)
  })

  test('ablak-lejárat: a windowMs letelte után a számláló nullázódik, a kérés újra átmegy', () => {
    const key = uniqueKey('expiry')
    expect(rateLimit(key, 1, 60_000)).toEqual({ ok: true, remaining: 0, retryAfterSec: 0 })
    expect(rateLimit(key, 1, 60_000).ok).toBe(false) // limiten túl az ablakon belül

    vi.advanceTimersByTime(60_001) // ablak lejárt

    const afterReset = rateLimit(key, 1, 60_000)
    expect(afterReset).toEqual({ ok: true, remaining: 0, retryAfterSec: 0 }) // új ablak, count=1
  })

  test('kulcsok függetlenek: az egyik kulcs kimerítése nem érinti a másikat', () => {
    const keyA = uniqueKey('indep-a')
    const keyB = uniqueKey('indep-b')
    rateLimit(keyA, 1, 60_000)
    expect(rateLimit(keyA, 1, 60_000).ok).toBe(false)
    expect(rateLimit(keyB, 1, 60_000).ok).toBe(true)
  })
})
