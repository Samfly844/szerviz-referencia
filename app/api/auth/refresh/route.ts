import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { rotateRefreshToken, type RotateResult } from '@/lib/refreshTokens'
import {
  createSession, SESSION_COOKIE, REFRESH_COOKIE,
  refreshCookieOptions, ACCESS_COOKIE_MAX_AGE,
} from '@/lib/session'
import { audit } from '@/lib/audit'
import { getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

// A refresh-token család (family) újrajátszása a legerősebb rendelkezésre álló
// session-lopás jelzés — korábban a `reused` flag elveszett a válaszban, sosem
// került AuditLog-ba (ws2-coverage-audit.md JWT-1, CRITICAL). Best-effort: az
// audit hibája ne akassza meg a válasz-cookie-k törlését.
async function auditRefreshReuse(req: NextRequest, rot: Extract<RotateResult, { ok: false }>): Promise<void> {
  if (!rot.reused) return
  try {
    await audit({
      action: 'JWT_VIOLATION',
      userId: rot.userId ?? null,
      entity: 'User',
      entityId: rot.userId ?? null,
      details: { reason: 'refresh_token_reuse', context: 'refresh_token', familyId: rot.familyId, deviceId: rot.deviceId },
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent'),
    })
  } catch { /* best-effort */ }
}

function accessCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: ACCESS_COOKIE_MAX_AGE,
    path: '/',
  }
}

// Csak relatív, biztonságos visszairány — open-redirect ellen.
function safeReturn(raw: string | null): string {
  if (!raw) return '/dashboard'
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/dashboard'
  return raw
}

// Friss access token a profilból (role/tenant újraolvasva → downgrade/deaktiválás azonnal hat).
async function buildAccess(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, workshopId: true, deactivatedAt: true },
  })
  if (!user || user.deactivatedAt) return null
  return createSession(user.id, user.email, user.role, user.workshopId)
}

// Middleware-redirect ág: rotál, beállítja a cookie-kat, és visszairányít az eredeti oldalra.
export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin
  const dest = safeReturn(req.nextUrl.searchParams.get('return'))
  const loginRedirect = () => {
    const r = NextResponse.redirect(new URL('/login', appUrl))
    r.cookies.delete(SESSION_COOKIE)
    r.cookies.delete(REFRESH_COOKIE)
    return r
  }

  const raw = req.cookies.get(REFRESH_COOKIE)?.value
  if (!raw) return loginRedirect()

  const rot = await rotateRefreshToken(raw)
  if (!rot.ok) {
    await auditRefreshReuse(req, rot)
    return loginRedirect()
  }

  const access = await buildAccess(rot.userId)
  if (!access) return loginRedirect()

  const r = NextResponse.redirect(new URL(dest, appUrl))
  r.cookies.set(SESSION_COOKIE, access, accessCookieOptions())
  r.cookies.set(REFRESH_COOKIE, rot.raw, refreshCookieOptions(rot.expiresAt))
  // Loop-guard: ha a frissített access mégis érvénytelennek tűnne (óra-eltérés),
  // a middleware ezt a 10s-os jelzőt látva login-ra dob, nem refresh-loopba.
  r.cookies.set('_rt_just', '1', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', maxAge: 10, path: '/',
  })
  return r
}

// Kliens (SPA/fetch) ág: JSON válasz, a cookie-kat itt is forgatjuk.
export async function POST(req: NextRequest) {
  const raw = req.cookies.get(REFRESH_COOKIE)?.value || req.headers.get('x-refresh-token')
  if (!raw) return NextResponse.json({ error: 'no_token' }, { status: 401 })

  const rot = await rotateRefreshToken(raw)
  if (!rot.ok) {
    await auditRefreshReuse(req, rot)
    const r = NextResponse.json({ error: rot.reused ? 'reuse_detected' : 'invalid' }, { status: 401 })
    r.cookies.delete(SESSION_COOKIE)
    r.cookies.delete(REFRESH_COOKIE)
    return r
  }

  const access = await buildAccess(rot.userId)
  if (!access) {
    const r = NextResponse.json({ error: 'user_unavailable' }, { status: 401 })
    r.cookies.delete(SESSION_COOKIE)
    r.cookies.delete(REFRESH_COOKIE)
    return r
  }

  const r = NextResponse.json({ ok: true })
  r.cookies.set(SESSION_COOKIE, access, accessCookieOptions())
  r.cookies.set(REFRESH_COOKIE, rot.raw, refreshCookieOptions(rot.expiresAt))
  return r
}
