// Egyszerű, in-memory rate limiter brute-force és spam védelemhez.
// Production-ben Redis-alapú megoldás ajánlott, de single-instance Fly.io
// deployhoz ez is megfelelő védelmet ad.

interface Entry {
  count: number
  resetAt: number
}

const globalForLimiter = globalThis as typeof globalThis & {
  __rateLimitStore?: Map<string, Entry>
}

const store = globalForLimiter.__rateLimitStore ?? new Map<string, Entry>()
globalForLimiter.__rateLimitStore = store

// Időnként takarítsuk a lejárt entryket, hogy ne nőjön a memória korlátlanul.
let lastSweep = Date.now()
function sweep() {
  const now = Date.now()
  if (now - lastSweep < 60_000) return
  lastSweep = now
  for (const [k, v] of store) {
    if (v.resetAt <= now) store.delete(k)
  }
}

export interface RateLimitResult {
  ok: boolean
  remaining: number
  retryAfterSec: number
}

/**
 * Token bucket-szerű rate limit kulcs (IP, email stb.) alapján.
 * @param key  egyedi azonosító — pl. `login:${ip}` vagy `register:${ip}`
 * @param max  hány kérelem engedélyezett az adott ablakban
 * @param windowMs  ablak hossza milliszekundumban
 */
// E2E teszt-mód: CI-ben minden kérés ugyanarról az IP-ről érkezik, így a valós
// limitek (pl. login 10/5perc/IP) garantáltan elfojtanák a tesztfutást. Két
// külön csatorna állíthatja be: a CI workflow (E2E_RATE_LIMIT_BYPASS, job-env)
// és a helyi Playwright futtatás (E2E_DISABLE_RATE_LIMIT, playwright.config.ts
// webServer.env). A bypass mindkét esetben csak nem-production futásban aktív —
// éles deployban a NODE_ENV=production önmagában kizárja.
function e2eBypass(): boolean {
  if (process.env.NODE_ENV === 'production') return false
  return process.env.E2E_RATE_LIMIT_BYPASS === '1' || process.env.E2E_DISABLE_RATE_LIMIT === 'true'
}

export function rateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  if (e2eBypass()) return { ok: true, remaining: max, retryAfterSec: 0 }
  sweep()
  const now = Date.now()
  const entry = store.get(key)

  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: max - 1, retryAfterSec: 0 }
  }

  entry.count++
  if (entry.count > max) {
    return {
      ok: false,
      remaining: 0,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    }
  }
  return { ok: true, remaining: max - entry.count, retryAfterSec: 0 }
}

/**
 * Step-up (jelszó-megerősítéses) érzékeny műveletek dedikált limitje — user-kulcsos,
 * mert egy eltérített (loppott cookie-jú) session bármilyen IP-ről próbálkozhat.
 * Az általános middleware 100/perc/IP+path limit önmagában túl laza lenne ehhez
 * (pl. MFA kikapcsolás, jelszócsere, tartalék kódok újragenerálása).
 */
export function stepUpRateLimit(action: string, userId: string): RateLimitResult {
  return rateLimit(`stepup:${action}:${userId}`, 5, 15 * 60_000)
}

export function getClientIp(req: { headers: Headers }): string {
  // Fly.io a fly-client-ip header-ben adja vissza a valós, kliens által nem hamisítható IP-t.
  // Ezt preferáljuk a x-forwarded-for előtt (utóbbi az app szintű proxy mögött spoofolható).
  const flyIp = req.headers.get('fly-client-ip')?.trim()
  if (flyIp) return flyIp
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) {
    const first = fwd.split(',')[0]?.trim()
    if (first) return first
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}
