// Külön session a SUPERADMIN-nak. Két fő ok, miért nem a sima szerviz_session-t használjuk:
//   1) Defense in depth — a normál user JWT-jét soha nem fogadjuk el admin route-on
//      (purpose='admin' claim hiányzik), így token visszahasználás kizárt.
//   2) UX — a fejlesztő/üzemeltető a saját workshop fiókjával is be lehet egyszerre
//      lépve, de attól még admin műveletekhez külön be kell jelentkeznie.

import { cookies, headers } from 'next/headers'
import { signToken, verifyToken, classifyTokenFailure, type JWTPayload } from './jwt'
import prisma from './prisma'
import { isEligibleAdmin } from './adminAuth'
import { audit } from './audit'

export const ADMIN_SESSION_COOKIE = 'szerviz_admin_session'

// Az admin sessionnek rövidebb élettartama van (2 óra), és minden request-en
// a DB-ből újra ellenőrizzük a jogosultságot — egy felfüggesztett admin
// azonnal kiesik, nem kell várni a token lejártát.
const ADMIN_SESSION_TTL_SEC = 2 * 60 * 60

export interface AdminSessionPayload extends JWTPayload {
  // Csak az admin token-eken van. Sima auth-token-ek elutasítva.
  purpose?: 'admin'
}

export async function createAdminSession(
  userId: string,
  email: string,
): Promise<string> {
  // A purpose claim a JWTPayload-on kívül esik, de a signToken spreaddel
  // beleengedi a body-ba — verifyToken nem ellenőrzi, mi viszont igen.
  return signToken(
    { userId, email, role: 'SUPERADMIN', workshopId: null, purpose: 'admin' } as unknown as Omit<
      JWTPayload,
      'iat' | 'exp'
    >,
    ADMIN_SESSION_TTL_SEC,
  )
}

/**
 * Visszaadja a payload-ot, ha:
 *  - van admin session cookie és aláírása érvényes
 *  - a token purpose='admin' (nem sima user token)
 *  - a hozzá tartozó User a DB-ben még mindig SUPERADMIN, email whitelistelve, nem deaktivált
 *
 * Minden más esetben null — a hívó oldal redirect-eljen /admin/login-ra.
 */
export async function getAdminSession(): Promise<AdminSessionPayload | null> {
  const store = await cookies()
  const token = store.get(ADMIN_SESSION_COOKIE)?.value
  if (!token) return null

  const payload = (await verifyToken(token)) as AdminSessionPayload | null
  if (!payload) {
    // Lejárt admin token normális (2h TTL). Minden más → biztonsági esemény.
    const reason = classifyTokenFailure(token)
    if (reason !== 'expired') {
      try {
        const h = await headers()
        await audit({
          action: 'JWT_VIOLATION',
          entity: 'SecurityEvent',
          details: { reason, context: 'admin_session', tokenPrefix: token.slice(0, 20) },
          ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
          userAgent: h.get('user-agent'),
        })
      } catch { /* best-effort */ }
    }
    return null
  }

  // Érvényes user-token admin végponton = privilege escalation / token-visszahasználási kísérlet
  if (payload.purpose !== 'admin') {
    try {
      const h = await headers()
      await audit({
        action: 'JWT_VIOLATION',
        entity: 'SecurityEvent',
        userId: payload.userId,
        actorEmail: payload.email,
        details: { reason: 'purpose_mismatch', context: 'admin_session', expected: 'admin', got: payload.purpose ?? 'none' },
        ip: h.get('fly-client-ip') || h.get('x-forwarded-for') || null,
        userAgent: h.get('user-agent'),
      })
    } catch { /* best-effort */ }
    return null
  }

  // Élő DB check minden request-en — ha az admint közben revokálták, azonnal kiesik
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, role: true, deactivatedAt: true },
  })
  if (!isEligibleAdmin(user)) return null

  return payload
}

export async function setAdminSessionCookie(token: string): Promise<void> {
  const store = await cookies()
  store.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict', // szigorúbb a sima session-nél — admin oldal CSRF ellen
    maxAge: ADMIN_SESSION_TTL_SEC,
    path: '/',
  })
}

export async function clearAdminSession(): Promise<void> {
  const store = await cookies()
  store.delete(ADMIN_SESSION_COOKIE)
}
