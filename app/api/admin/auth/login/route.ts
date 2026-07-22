import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { verifyPassword } from '@/lib/password'
import { logger } from '@/lib/observability/logger'
import { getLatencyMs, resolveTraceId } from '@/lib/observability/opentelemetry'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import { isEligibleAdmin } from '@/lib/adminAuth'
import { createAdminSession, ADMIN_SESSION_COOKIE } from '@/lib/adminSession'
import { createAdminOtp, isSmsTwoFactorAvailable, buildOtpSmsMessage, ADMIN_OTP_PENDING_COOKIE } from '@/lib/adminOtp'
import { signToken } from '@/lib/jwt'
import { sendSms } from '@/lib/sms'

const Schema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
})

export async function POST(req: NextRequest) {
  const startedAt = performance.now()
  const traceId = resolveTraceId(req.headers)
  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')

  // Sokkal szigorúbb rate limit, mint a normál loginon — admin egy nagyon szűk
  // felhasználói kör, 3 sikertelen próba óránként IP-nként bőven elég. Bruteforce
  // ellen mindkét tengelyen (IP + email) limitálunk a credential stuffing miatt.
  const ipLimit = rateLimit(`admin-login:ip:${ip}`, 5, 60 * 60_000)
  if (!ipLimit.ok) {
    logger.warn('admin.login.rate_limited_ip', { traceId, ip, retryAfter: ipLimit.retryAfterSec })
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/admin/auth/login', scope: 'ip' } })
    return NextResponse.json(
      { error: 'Túl sok kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } },
    )
  }

  let parsed
  try {
    const body = await req.json()
    parsed = Schema.safeParse(body)
  } catch {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }
  if (!parsed?.success) {
    return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
  }

  const { email, password } = parsed.data
  const emailKey = email.toLowerCase()

  const emailLimit = rateLimit(`admin-login:email:${emailKey}`, 5, 60 * 60_000)
  if (!emailLimit.ok) {
    logger.warn('admin.login.rate_limited_email', { traceId, retryAfter: emailLimit.retryAfterSec })
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: emailKey, ip, details: { endpoint: '/api/admin/auth/login', scope: 'email' } })
    return NextResponse.json(
      { error: 'Túl sok sikertelen kísérlet. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSec) } },
    )
  }

  // Egyetlen univerzális hibaüzenet — kívülről nem lehet eldönteni,
  // hogy a user nem létezik, nem admin, vagy csak rossz a jelszó.
  const failResponse = () =>
    NextResponse.json({ error: 'Hibás bejelentkezési adatok.' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { email: emailKey },
    select: {
      id: true,
      email: true,
      phone: true,
      role: true,
      passwordHash: true,
      deactivatedAt: true,
    },
  })

  // Constant-time verify: akkor is futtatunk egy hash-checket, ha a user nem
  // létezik, hogy a válaszidő ne árulja el a user létezését.
  const fakeHash =
    '0000000000000000000000000000000000000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'
  const passwordOk = user
    ? verifyPassword(password, user.passwordHash)
    : (verifyPassword(password, fakeHash), false)

  const eligible = isEligibleAdmin(
    user
      ? { id: user.id, email: user.email, role: user.role, deactivatedAt: user.deactivatedAt }
      : null,
  )

  if (!user || !passwordOk || !eligible) {
    logger.warn('admin.login.failed', {
      traceId,
      ip,
      attemptedEmail: emailKey,
      passwordOk,
      eligible,
      latencyMs: getLatencyMs(startedAt),
    })
    await audit({
      userId: user?.id ?? null,
      actorEmail: emailKey,
      action: 'ADMIN_LOGIN_FAIL',
      entity: 'User',
      entityId: user?.id ?? null,
      details: { ip, reason: !user ? 'no_user' : !passwordOk ? 'bad_password' : 'not_eligible' },
      ip,
      userAgent,
    })
    return failResponse()
  }

  // ── SMS 2FA ─────────────────────────────────────────────────────────
  // Ha az SMS infra élesítve van ÉS van phone az adminnak → OTP kötelező.
  // Egyébként átugorjuk a 2FA-t (audit logban jelölve: ADMIN_OTP_SKIPPED),
  // hogy működő SMS provider nélkül se zárjuk ki az admint.
  const needs2fa = isSmsTwoFactorAvailable(user.phone)

  if (needs2fa) {
    const { code } = await createAdminOtp(user.id, ip)
    const smsResult = await sendSms({
      to: user.phone!,
      message: buildOtpSmsMessage(code),
      critical: true,
    })

    // Pending session token: 5 perc TTL, csak az OTP verify-hez használható.
    // A purpose claim a verifyToken-en kívül van — saját kód ellenőrzi.
    const pendingToken = await signToken(
      {
        userId: user.id,
        email: user.email,
        role: 'SUPERADMIN',
        workshopId: null,
        purpose: 'admin_otp_pending',
      } as unknown as Parameters<typeof signToken>[0],
      5 * 60,
    )

    const response = NextResponse.json({ needs2fa: true })
    response.cookies.set(ADMIN_OTP_PENDING_COOKIE, pendingToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 5 * 60,
      path: '/',
    })

    logger.info('admin.login.otp_requested', {
      traceId,
      userId: user.id,
      smsProvider: smsResult.provider,
      smsSent: smsResult.success && !smsResult.skipped,
      latencyMs: getLatencyMs(startedAt),
    })
    await audit({
      userId: user.id,
      actorEmail: user.email,
      action: 'ADMIN_OTP_REQUESTED',
      entity: 'User',
      entityId: user.id,
      details: {
        smsProvider: smsResult.provider,
        smsSent: smsResult.success && !smsResult.skipped,
        smsError: smsResult.error ?? null,
      },
      ip,
      userAgent,
    })

    return response
  }

  // ── 2FA átugorva (SMS_ENABLED=false vagy nincs phone) ───────────────
  const token = await createAdminSession(user.id, user.email)
  const response = NextResponse.json({ ok: true })
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 2 * 60 * 60,
    path: '/',
  })

  logger.info('admin.login.success', {
    traceId,
    userId: user.id,
    twoFactor: false,
    latencyMs: getLatencyMs(startedAt),
  })
  await audit({
    userId: user.id,
    actorEmail: user.email,
    action: 'ADMIN_OTP_SKIPPED',
    entity: 'User',
    entityId: user.id,
    details: { reason: !user.phone ? 'no_phone' : 'sms_disabled' },
    ip,
    userAgent,
  })
  await audit({
    userId: user.id,
    actorEmail: user.email,
    action: 'ADMIN_LOGIN',
    entity: 'User',
    entityId: user.id,
    ip,
    userAgent,
  })
  return response
}
