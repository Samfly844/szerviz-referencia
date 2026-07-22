import type { APIRequestContext, BrowserContext, Page, Cookie } from '@playwright/test'

export interface LoginCredentials {
  email: string
  password: string
}

/**
 * Bejelentkezés az API-n keresztül — a session cookie-t a request context tárolja.
 * Playwright automatikusan megosztja a cookie-t az ugyanazon `context`-en belüli
 * `page` és `request` objektumok között.
 *
 * 429 esetén rövid backoffal újrapróbálja (a middleware `/api/auth/login`-ra
 * 10 kérés/1 perc limitet alkalmaz, CI-ban egyetlen "unknown" IP-kulcs alatt —
 * lásd middleware.ts AUTH_MAX_REQUESTS). Ez azért fontos, mert enélkül egy
 * átmeneti 429 a Playwright teszt-retry mechanizmusán keresztül csak tovább
 * hizlalná a kérésszámot ugyanabban az időablakban (önerősítő hibaciklus),
 * ahelyett hogy kivárná az ablak megnyílását.
 */
export async function loginViaApi(request: APIRequestContext, creds: LoginCredentials): Promise<void> {
  const MAX_ATTEMPTS = 3
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await request.post('/api/auth/login', {
      data: { email: creds.email, password: creds.password },
    })

    if (res.ok()) return

    if (res.status() === 429 && attempt < MAX_ATTEMPTS) {
      const retryAfterHeader = res.headers()['retry-after']
      const retryAfterSec = retryAfterHeader ? parseInt(retryAfterHeader, 10) : NaN
      // Max 10s/próbálkozás — a hívók (beforeAll) explicit hosszabb hook-timeout-tal
      // számolnak (lásd mobile-responsive.spec.ts), de nem akarunk feleslegesen a
      // teljes Retry-After-t (akár ~60mp) kivárni, ha úgyis lesz még próbálkozás.
      const waitMs = Math.min(Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 4_000, 10_000)
      await new Promise(resolve => setTimeout(resolve, waitMs))
      continue
    }

    const body = await res.text()
    throw new Error(`Login sikertelen (${res.status()}): ${body}`)
  }
}

/**
 * Trial user bejelentkezési adatai a process.env-ből (global-setup által beállítva).
 */
export function trialCreds(): LoginCredentials {
  const email = process.env.E2E_TRIAL_EMAIL
  const password = process.env.E2E_TRIAL_PASS
  if (!email || !password) throw new Error('E2E trial user adatok hiányoznak (global-setup lefutott?)')
  return { email, password }
}

/**
 * Starter (VIDEOCHECK aktív) user bejelentkezési adatai.
 */
export function starterCreds(): LoginCredentials {
  const email = process.env.E2E_STARTER_EMAIL
  const password = process.env.E2E_STARTER_PASS
  if (!email || !password) throw new Error('E2E starter user adatok hiányoznak')
  return { email, password }
}

/**
 * Egyszeri bejelentkezés egy dedikált, eldobható API-context-en, majd a session
 * cookie-k visszaadása. Használat: `test.beforeAll`-ban hívva egyszer egy egész
 * describe-blokkhoz, utána `context.addCookies(cookies)` a `beforeEach`-ben —
 * így NEM fut le a `/api/auth/login` rate limitje (10/5perc IP-nként, 8/15perc
 * emailenként) minden egyes tesztnél újra, csak egyszer a blokk elején.
 */
export async function loginOnceAndGetCookies(
  playwright: { request: { newContext(options?: { baseURL?: string }): Promise<APIRequestContext> } },
  creds: LoginCredentials,
  baseURL = 'http://127.0.0.1:3000',
): Promise<Cookie[]> {
  const requestContext = await playwright.request.newContext({ baseURL })
  try {
    await loginViaApi(requestContext, creds)
    const state = await requestContext.storageState()
    return state.cookies
  } finally {
    await requestContext.dispose()
  }
}
