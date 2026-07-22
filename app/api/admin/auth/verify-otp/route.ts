import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { verifyToken, classifyTokenFailure } from '@/lib/jwt'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import { logger } from '@/lib/observability/logger'
import { isEligibleAdmin } from '@/lib/adminAuth'
import { createAdminSession, ADMIN_SESSION_COOKIE } from '@/lib/adminSession'
import {
  verifyAdminOtp,
  ADMIN_OTP_PENDING_COOKIE,
  ADMIN_OTP_PENDING_PURPOSE,
  OTP_LENGTH,
} from '@/lib/adminOtp'

const Schema = z.object({
  code: z.string().regex(/^\d+$/, 'Csak számjegyek').length(OTP_LENGTH),
})

export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  // Szigorú IP rate limit a brute force ellen
  const ipLim = rateLimit(`admin-otp:ip:${ip}`, 10, 60 * 60_000)
  if (!ipLim.ok) {
    void audit({
      action: 'RATE_LIMIT_BREACH', entity: 'User', ip, userAgent,
      details: { endpoint: '/api/admin/auth/verify-otp', scope: 'ip' },
    })
    return NextResponse.json(
      { error: 'Túl sok kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLim.retryAfterSec) } },
    )
  }

  // A pending session cookie-ból kiderül, melyik usernek küldtük az OTP-t
  const pendingToken = req.cookies.get(ADMIN_OTP_PENDING_COOKIE)?.value
  if (!pendingToken) {
    return NextResponse.json({ error: 'Lejárt vagy érvénytelen munkamenet. Jelentkezzen be újra.' }, { status: 401 })
  }
  const pendingPayload = await verifyToken(pendingToken)
  const purpose = (pendingPayload as unknown as { purpose?: string } | null)?.purpose
  if (!pendingPayload || purpose !== ADMIN_OTP_PENDING_PURPOSE) {
    // JWT-3 (ws2-coverage-audit.md, MEDIUM): a pendingToken hamisítási kísérlete
    // (alg=none, manipulált exp, stb.) eddig néma maradt — lejárt token normális,
    // minden más (classifyTokenFailure) tényleges gyanús jel.
    const reason = classifyTokenFailure(pendingToken)
    if (reason && reason !== 'expired') {
      void audit({
        action: 'JWT_VIOLATION', entity: 'SecurityEvent',
        details: { reason, context: 'admin_otp_pending', tokenPrefix: pendingToken.slice(0, 20) },
        ip, userAgent,
      })
    }
    return NextResponse.json({ error: 'Lejárt vagy érvénytelen munkamenet. Jelentkezzen be újra.' }, { status: 401 })
  }

  let parsed
  try {
    parsed = Schema.safeParse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérés' }, { status: 400 })
  }
  if (!parsed?.success) {
    return NextResponse.json({ error: 'Érvénytelen kód (6 számjegy)' }, { status: 400 })
  }

  // Per-user rate limit is — egy admin sem próbálkozhat tömegesen
  const userLim = rateLimit(`admin-otp:user:${pendingPayload.userId}`, 10, 60 * 60_000)
  if (!userLim.ok) {
    void audit({
      userId: pendingPayload.userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: pendingPayload.userId,
      ip, userAgent, details: { endpoint: '/api/admin/auth/verify-otp', scope: 'user' },
    })
    return NextResponse.json(
      { error: 'Túl sok kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(userLim.retryAfterSec) } },
    )
  }

  // Élő DB check — közben felfüggesztett admin kiesik
  const user = await prisma.user.findUnique({
    where: { id: pendingPayload.userId },
    select: { id: true, email: true, role: true, deactivatedAt: true },
  })
  if (!isEligibleAdmin(user)) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva.' }, { status: 403 })
  }

  const result = await verifyAdminOtp(user!.id, parsed.data.code)

  if (!result.ok) {
    logger.warn('admin.otp.verify_failed', { userId: user!.id, reason: result.reason, ip })
    await audit({
      userId: user!.id,
      actorEmail: user!.email,
      action: 'ADMIN_OTP_FAIL',
      entity: 'User',
      entityId: user!.id,
      details: { reason: result.reason },
      ip,
      userAgent,
    })
    const msg =
      result.reason === 'EXPIRED'
        ? 'Az OTP lejárt. Jelentkezzen be újra.'
        : result.reason === 'TOO_MANY_ATTEMPTS'
          ? 'Túl sok hibás próbálkozás. Jelentkezzen be újra.'
          : result.reason === 'NOT_FOUND'
            ? 'Nincs aktív kód. Jelentkezzen be újra.'
            : 'Hibás kód.'
    return NextResponse.json({ error: msg }, { status: 401 })
  }

  // Siker → admin session kiállítása + pending cookie törlése
  const token = await createAdminSession(user!.id, user!.email)
  const response = NextResponse.json({ ok: true })
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 2 * 60 * 60,
    path: '/',
  })
  response.cookies.delete(ADMIN_OTP_PENDING_COOKIE)

  logger.info('admin.login.success', { userId: user!.id, twoFactor: true })
  await audit({
    userId: user!.id,
    actorEmail: user!.email,
    action: 'ADMIN_OTP_VERIFIED',
    entity: 'User',
    entityId: user!.id,
    ip,
    userAgent,
  })
  await audit({
    userId: user!.id,
    actorEmail: user!.email,
    action: 'ADMIN_LOGIN',
    entity: 'User',
    entityId: user!.id,
    details: { twoFactor: true },
    ip,
    userAgent,
  })
  return response
}
