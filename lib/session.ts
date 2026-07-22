import { cookies, headers } from 'next/headers'
import { signAccessToken, verifyToken, classifyTokenFailure, type JWTPayload, ACCESS_TTL_SEC } from './jwt'
import prisma from './prisma'
import { audit } from './audit'

export const SESSION_COOKIE = 'szerviz_session'
export const REFRESH_COOKIE = 'szerviz_refresh'

// Az access (session) cookie élettartama az access token TTL-jéhez igazítva (24h).
export const ACCESS_COOKIE_MAX_AGE = ACCESS_TTL_SEC

// A refresh cookie HttpOnly + (prodban) Secure, SameSite=Lax, path '/' (a middleware is olvassa).
export function refreshCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    expires: expiresAt,
    path: '/',
  }
}

// In-memory cache a session-revoke szempontokhoz (passwordChangedAt + deactivatedAt)
// TTL: 60 másodperc; admin deaktiválás után max ennyi időn belül kizárul a user
const globalForSessionCache = globalThis as typeof globalThis & {
  __pwChangedAtCache?: Map<string, { changedAtSec: number; deactivated: boolean; cachedAt: number }>
}
const pwChangedAtCache =
  globalForSessionCache.__pwChangedAtCache ??
  new Map<string, { changedAtSec: number; deactivated: boolean; cachedAt: number }>()
globalForSessionCache.__pwChangedAtCache = pwChangedAtCache

const CACHE_TTL_MS = 60_000

interface SessionUserSnapshot {
  changedAtSec: number
  deactivated: boolean
}

async function getUserSnapshot(userId: string): Promise<SessionUserSnapshot> {
  const now = Date.now()
  const cached = pwChangedAtCache.get(userId)
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return { changedAtSec: cached.changedAtSec, deactivated: cached.deactivated }
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordChangedAt: true, deactivatedAt: true },
  })
  const changedAtSec = user?.passwordChangedAt
    ? Math.floor(user.passwordChangedAt.getTime() / 1000)
    : 0
  const deactivated = !!user?.deactivatedAt
  pwChangedAtCache.set(userId, { changedAtSec, deactivated, cachedAt: now })
  return { changedAtSec, deactivated }
}

// Cache törlése jelszócsere után — azonnali hatályba lépés
export function invalidatePasswordCache(userId: string): void {
  pwChangedAtCache.delete(userId)
}

export async function createSession(
  userId: string,
  email: string,
  role = 'OWNER',
  workshopId: string | null = null
): Promise<string> {
  // Rövid (24h) access token tenantId + jti claimekkel (1. réteg).
  return signAccessToken({ userId, email, role, workshopId })
}

export async function getSession(): Promise<JWTPayload | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null
  const payload = await verifyToken(token)
  if (!payload) {
    // Csak tényleges támadási mintákat logolunk — lejárt token normális, nem audit-anyag.
    const reason = classifyTokenFailure(token)
    if (reason !== 'expired') {
      try {
        const h = await headers()
        await audit({
          action: 'JWT_VIOLATION',
          entity: 'SecurityEvent',
          details: { reason, tokenPrefix: token.slice(0, 20) },
          ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
          userAgent: h.get('user-agent'),
        })
      } catch { /* best-effort — ne akassza meg a kérést */ }
    }
    return null
  }

  const snapshot = await getUserSnapshot(payload.userId)

  // Admin által deaktivált fiók sessionjét azonnal kizárjuk
  if (snapshot.deactivated) return null

  // Jelszócsere utáni token invalidáció: ha a token a jelszócsere előtt lett kiállítva, érvénytelen
  if (snapshot.changedAtSec > 0 && payload.iat < snapshot.changedAtSec) {
    return null
  }

  return payload
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: ACCESS_COOKIE_MAX_AGE,
    path: '/',
  })
}

export async function clearSession(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}
