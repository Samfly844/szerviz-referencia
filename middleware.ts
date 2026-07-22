import { NextResponse } from 'next/server'
import type { NextRequest, NextFetchEvent } from 'next/server'
import { verifyToken, classifyTokenFailure } from '@/lib/jwt'
import { distributedRateLimit } from '@/lib/distributedRateLimit'
import {
  relayAudit, isFirstBreachInWindow, buildJwtViolationPayload, buildRateLimitBreachPayload,
} from '@/lib/edgeSecurityAudit'

// A belső audit-relay route sosem eshet át a lenti globális IP-rate-limiteren —
// különben egy blokkolt kérés relay-hívása saját magát is blokkolhatná (öngerjesztő
// hurok). Timing-safe titok védi (app/api/internal/security-audit/route.ts), nem az
// IP-limiter — lásd lib/edgeSecurityAudit.ts fejléc-kommentje.
const INTERNAL_AUDIT_RELAY_PATH = '/api/internal/security-audit'

const WINDOW_MS = 60_000
const MAX_REQUESTS = 100
// Szigorúbb limit az autentikációs route-okra (brute-force védelemhez)
const AUTH_MAX_REQUESTS = 10
const AUTH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/resend-verification',
])
// Admin route-ok még szigorúbb limittel — ez egy ~1-2 fős felhasználói kör
const ADMIN_AUTH_MAX_REQUESTS = 5
const ADMIN_AUTH_PATHS = new Set(['/api/admin/auth/login', '/api/admin/auth/verify-otp'])

type RateEntry = { count: number; resetAt: number }

const globalForRateLimit = globalThis as typeof globalThis & {
  __apiRateLimitStore?: Map<string, RateEntry>
}

const rateLimitStore =
  globalForRateLimit.__apiRateLimitStore ?? new Map<string, RateEntry>()
globalForRateLimit.__apiRateLimitStore = rateLimitStore

// Memory leak megelőzés: ha a store túl nagy, eltávolítja a lejárt bejegyzéseket
function maybeCleanup(now: number) {
  if (rateLimitStore.size > 5000) {
    for (const [key, entry] of rateLimitStore.entries()) {
      if (entry.resetAt <= now) rateLimitStore.delete(key)
    }
  }
}

function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.headers.set('X-XSS-Protection', '1; mode=block')
  res.headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://js.stripe.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://res.cloudinary.com https://*.r2.dev",
      "media-src 'self' https://*.r2.dev",
      "connect-src 'self' https://api.stripe.com https://*.r2.dev https://*.r2.cloudflarestorage.com",
      "frame-src https://js.stripe.com https://hooks.stripe.com",
    ].join('; ')
  )
  return res
}

function withAdminSecurityHeaders(res: NextResponse): NextResponse {
  // Az admin oldal soha ne legyen indexelhető / cache-elhető / iframe-ezhető
  res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  res.headers.set('Pragma', 'no-cache')
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()')
  return res
}

function getClientId(request: NextRequest): string {
  const flyIp = request.headers.get('fly-client-ip')?.trim()
  if (flyIp) return flyIp
  const fwd = request.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0]?.trim() || 'unknown'
  return request.headers.get('x-real-ip')?.trim() || 'unknown'
}

// A natív mobilapp (Capacitor) különböző sémákon és origin-okon fut:
//   - Android (androidScheme: 'https'): https://localhost
//   - iOS (Capacitor): capacitor://localhost
//   - Ionic régebbi: ionic://localhost
// Nincs origin header → szintén engedélyezzük (natív fetch nem küld Origin-t).
const MOBILE_ALLOWED_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'ionic://localhost',
])

function withCors(res: NextResponse, origin: string | null, pathname: string): NextResponse {
  let allowOrigin: string | null = null

  // /api/mobile/* — natív mobilapp számára engedélyezett origin-ok. SOHA ne
  // tükrözzünk vissza tetszőleges Origin-t (reflected-origin CORS) — csak az
  // ismert natív sémákat, vagy webes teszteléshez a TÉNYLEGES saját domain-t.
  if (pathname.startsWith('/api/mobile')) {
    const ownAppOrigin = process.env.NEXT_PUBLIC_APP_URL
    if (!origin || MOBILE_ALLOWED_ORIGINS.has(origin)) {
      allowOrigin = origin || '*'
    } else if (ownAppOrigin && origin === ownAppOrigin) {
      allowOrigin = origin
    }
    // egyéb, ismeretlen origin → nem állítunk Allow-Origin fejlécet (a böngésző elutasítja)
  } else {
    allowOrigin = process.env.NODE_ENV === 'development'
      ? (origin || 'http://localhost:3000')
      : (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  }

  if (allowOrigin) {
    res.headers.set('Access-Control-Allow-Origin', allowOrigin)
    res.headers.set('Access-Control-Allow-Credentials', 'true')
  }
  res.headers.set('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key')
  res.headers.set('Vary', 'Origin')
  return res
}

export async function middleware(request: NextRequest, event: NextFetchEvent): Promise<NextResponse> {
  const { pathname } = request.nextUrl
  const origin = request.headers.get('origin')

  if (request.method === 'OPTIONS' && pathname.startsWith('/api')) {
    return withCors(new NextResponse(null, { status: 204 }), origin, pathname)
  }

  if (pathname.startsWith('/dashboard')) {
    const token = request.cookies.get('szerviz_session')?.value
    const payload = token ? await verifyToken(token) : null
    if (!payload) {
      // JWT-2 (ws2-coverage-audit.md): csak tényleges támadási mintát auditálunk
      // (lejárt token normális) — ugyanaz a szűrés, mint lib/session.ts getSession()-ben.
      if (token) {
        const reason = classifyTokenFailure(token)
        if (reason && reason !== 'expired') {
          event.waitUntil(relayAudit(request.nextUrl.origin, buildJwtViolationPayload({
            context: 'middleware_dashboard', path: pathname,
            ip: getClientId(request), userAgent: request.headers.get('user-agent'),
            reason, tokenPrefix: token.slice(0, 20),
          })))
        }
      }
      // Access lejárt/hiányzik: ha van refresh cookie és még nem most frissítettünk,
      // a Node-runtime /api/auth/refresh végpontra irányítunk (Edge-ben nincs Prisma).
      const hasRefresh = !!request.cookies.get('szerviz_refresh')?.value
      const justRefreshed = !!request.cookies.get('_rt_just')?.value
      if (hasRefresh && !justRefreshed) {
        const url = new URL('/api/auth/refresh', request.url)
        url.searchParams.set('return', pathname + request.nextUrl.search)
        return NextResponse.redirect(url)
      }
      const res = NextResponse.redirect(new URL('/login', request.url))
      res.cookies.delete('szerviz_session')
      if (justRefreshed) res.cookies.delete('_rt_just')
      return res
    }
    const res = withSecurityHeaders(NextResponse.next())
    // Bejelentkezéshez kötött, felhasználó-specifikus tartalom — sosem indexelhető.
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    return res
  }

  // /admin route — élő DB check a layout-ban történik (getAdminSession),
  // middleware csak az olcsó token-jelenlét check-et + biztonsági fejléceket
  // intézi, hogy a támadó még a layout futtatásig se jusson el cookie nélkül.
  if (pathname.startsWith('/admin')) {
    // Login oldalra cookie nélkül is be lehet menni; minden más admin oldalra nem.
    const isLoginPage = pathname === '/admin/login'
    if (!isLoginPage) {
      const adminToken = request.cookies.get('szerviz_admin_session')?.value
      if (!adminToken) {
        return withAdminSecurityHeaders(
          withSecurityHeaders(NextResponse.redirect(new URL('/admin/login', request.url))),
        )
      }
      const payload = await verifyToken(adminToken)
      // Cast: a verifyToken nem ellenőrzi a purpose claim-et, mi igen
      const purpose = (payload as unknown as { purpose?: string } | null)?.purpose
      if (!payload || purpose !== 'admin') {
        // JWT-2: érvényes user-token admin route-on = purpose_mismatch (privilege
        // escalation kísérlet); érvénytelen aláírás/lejárat esetén classifyTokenFailure
        // dönt — ugyanaz a szűrés, mint lib/adminSession.ts getAdminSession()-ben.
        const reason = payload ? 'purpose_mismatch' : classifyTokenFailure(adminToken)
        if (reason && reason !== 'expired') {
          event.waitUntil(relayAudit(request.nextUrl.origin, buildJwtViolationPayload({
            context: 'middleware_admin', path: pathname,
            ip: getClientId(request), userAgent: request.headers.get('user-agent'),
            reason, tokenPrefix: adminToken.slice(0, 20),
          })))
        }
        const res = NextResponse.redirect(new URL('/admin/login', request.url))
        res.cookies.delete('szerviz_admin_session')
        return withAdminSecurityHeaders(withSecurityHeaders(res))
      }
    }
    return withAdminSecurityHeaders(withSecurityHeaders(NextResponse.next()))
  }

  if (pathname.startsWith('/api')) {
    // A belső audit-relay route KIVÉTEL a globális limiterből — timingSafeEqual titok
    // védi (lásd fenti INTERNAL_AUDIT_RELAY_PATH komment), nem az IP-limiter, és soha
    // nem szabad, hogy egy blokkolt kérés relay-hívása saját magát is elakassza.
    if (pathname === INTERNAL_AUDIT_RELAY_PATH) {
      return withCors(withSecurityHeaders(NextResponse.next()), origin, pathname)
    }

    // E2E teszt-mód: CI-ben minden kérés egy IP-ről ("unknown") érkezik, a valós
    // limitek elfojtanák a tesztfutást. Két külön csatorna állíthatja be: a CI
    // workflow (E2E_RATE_LIMIT_BYPASS) és a helyi Playwright futtatás
    // (E2E_DISABLE_RATE_LIMIT, playwright.config.ts webServer.env) — ez a
    // middleware-szintű limit független a lib/rateLimit.ts-től (Edge runtime,
    // külön store), ezért itt is kell a bypass. Mindkét esetben csak
    // nem-production futásban aktív — éles deployban a NODE_ENV kizárja.
    const e2eBypass =
      process.env.NODE_ENV !== 'production' &&
      (process.env.E2E_RATE_LIMIT_BYPASS === '1' || process.env.E2E_DISABLE_RATE_LIMIT === 'true')

    if (!e2eBypass) {
      const now = Date.now()
      maybeCleanup(now)

      const clientId = getClientId(request)
      const key = `${clientId}:${pathname}`
      const limit = ADMIN_AUTH_PATHS.has(pathname)
        ? ADMIN_AUTH_MAX_REQUESTS
        : AUTH_PATHS.has(pathname)
          ? AUTH_MAX_REQUESTS
          : MAX_REQUESTS

      // Elosztott (Upstash) limit, ha konfigurált; hiba/hiányzó env → in-memory fallback (3. réteg).
      let blocked = false
      let retryAfterSec = Math.ceil(WINDOW_MS / 1000)
      // RLB-C1 (ws2-coverage-audit.md): a nyers számláló a transition-alapú audit-tüzeléshez —
      // lásd lib/edgeSecurityAudit.ts isFirstBreachInWindow() fejléc-kommentje.
      let breachCount: number | null = null

      const dist = await distributedRateLimit(`mw:${key}`, limit, WINDOW_MS)
      if (dist) {
        blocked = !dist.ok
        if (dist.retryAfterSec) retryAfterSec = dist.retryAfterSec
        breachCount = dist.count
      } else {
        const existing = rateLimitStore.get(key)
        if (!existing || existing.resetAt <= now) {
          rateLimitStore.set(key, { count: 1, resetAt: now + WINDOW_MS })
        } else {
          existing.count += 1
        }
        const current = rateLimitStore.get(key)!
        if (current.count > limit) {
          blocked = true
          retryAfterSec = Math.max(Math.ceil((current.resetAt - now) / 1000), 1)
        }
        breachCount = current.count
      }

      if (blocked) {
        if (breachCount !== null && isFirstBreachInWindow(breachCount, limit)) {
          event.waitUntil(relayAudit(request.nextUrl.origin, buildRateLimitBreachPayload({
            context: 'middleware_global_rate_limit', path: pathname,
            ip: clientId, userAgent: request.headers.get('user-agent'),
            limitKey: key,
          })))
        }
        const res = NextResponse.json(
          { error: 'Too many requests. Please try again later.' },
          { status: 429 }
        )
        res.headers.set('Retry-After', String(Math.max(retryAfterSec, 1)))
        return withCors(withSecurityHeaders(res), origin, pathname)
      }
    }

    // /api/admin/* válaszokra extra biztonsági fejlécek
    if (pathname.startsWith('/api/admin')) {
      return withCors(withAdminSecurityHeaders(withSecurityHeaders(NextResponse.next())), origin, pathname)
    }
    return withCors(withSecurityHeaders(NextResponse.next()), origin, pathname)
  }

  return withSecurityHeaders(NextResponse.next())
}

export const config = {
  matcher: ['/api/:path*', '/dashboard/:path*', '/admin/:path*'],
}
