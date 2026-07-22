import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { LoginSchema } from '@/lib/schemas'
import { verifyPasswordSafe } from '@/lib/password'
import { createSession, REFRESH_COOKIE, refreshCookieOptions, ACCESS_COOKIE_MAX_AGE } from '@/lib/session'
import { issueRefreshToken } from '@/lib/refreshTokens'
import { logger } from '@/lib/observability/logger'
import { getLatencyMs, resolveTraceId } from '@/lib/observability/opentelemetry'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import { sendOtp } from '@/lib/mfaOtp'
import { verifyMfaCode, type MfaMethod } from '@/lib/mfaVerify'

export async function POST(req: NextRequest) {
  const startedAt = performance.now()
  const traceId = resolveTraceId(req.headers)

  try {
    const ip = getClientIp(req)
    const ipLimit = rateLimit(`login:ip:${ip}`, 10, 5 * 60_000)
    if (!ipLimit.ok) {
      logger.warn('auth.login.rate_limited', { traceId, ip, retryAfter: ipLimit.retryAfterSec })
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/auth/login', scope: 'ip' } })
      return NextResponse.json(
        { error: 'Túl sok bejelentkezési kísérlet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
      )
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
    }
    const parsed = LoginSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })
    }

    const { email, password } = parsed.data

    // Per-account rate limit — credential stuffing védelem
    const emailLimit = rateLimit(`login:email:${email.toLowerCase()}`, 8, 15 * 60_000)
    if (!emailLimit.ok) {
      logger.warn('auth.login.account_rate_limited', { traceId, retryAfter: emailLimit.retryAfterSec })
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: email, ip, details: { endpoint: '/api/auth/login', scope: 'email' } })
      return NextResponse.json(
        { error: 'Túl sok sikertelen kísérlet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSec) } }
      )
    }

    const user = await prisma.user.findUnique({ where: { email } })

    // Constant-time response to prevent user enumeration:
    // a verifyPasswordSafe a DUMMY_HASH ellen fut, ha a user nem létezik — így a scrypt költség mindig azonos.
    const passwordOk = verifyPasswordSafe(password, user?.passwordHash)
    if (!user || !passwordOk) {
      logger.warn('auth.login.failed', { traceId, statusCode: 401, latencyMs: getLatencyMs(startedAt) })
      const userAgent = req.headers.get('user-agent')
      await audit({
        userId: user?.id ?? null,
        actorEmail: email,
        action: 'LOGIN_FAIL',
        entity: 'User',
        entityId: user?.id ?? null,
        ip,
        userAgent,
      })
      return NextResponse.json({ error: 'Hibás email cím vagy jelszó.' }, { status: 401 })
    }

    if (user.deactivatedAt) {
      logger.warn('auth.login.deactivated', { traceId, userId: user.id })
      await audit({
        userId: user.id,
        actorEmail: user.email,
        action: 'LOGIN_FAIL',
        entity: 'User',
        entityId: user.id,
        details: { reason: 'deactivated' },
        ip,
        userAgent: req.headers.get('user-agent'),
      })
      // Szándékosan általános hibaüzenet — ne fedjük fel, hogy a fiók létezik
      return NextResponse.json({ error: 'A fiók nem elérhető. Kérjük vegye fel a kapcsolatot az ügyfélszolgálattal.' }, { status: 403 })
    }

    if (!user.emailVerifiedAt && user.role === 'OWNER') {
      return NextResponse.json({ error: 'Az email cím nincs megerősítve.' }, { status: 403 })
    }

    // SUPERADMIN nem léphet be a normál loginon — külön /admin/login-on kell
    if (user.role === 'SUPERADMIN') {
      return NextResponse.json({ error: 'Hibás email cím vagy jelszó.' }, { status: 401 })
    }

    // MFA — ha a fióknál TOTP és/vagy SMS aktív, a kód kötelező (kétlépcsős bejelentkezés).
    // „A" megközelítés: nincs challenge-token, a kliens a jelszót+kódot küldi újra.
    const hasTotp = !!user.totpEnabledAt
    const hasSms = !!user.mfaSmsEnabledAt
    let mfaMethodUsed: MfaMethod | null = null
    if (hasTotp || hasSms) {
      const code = parsed.data.mfaCode ?? parsed.data.totpCode // totpCode = legacy kompat.
      if (!code) {
        // 1. lépés: jelszó OK, de kód kell — visszaadjuk az elérhető módszereket.
        const methods: MfaMethod[] = []
        if (hasTotp) methods.push('totp')
        if (hasSms) methods.push('sms')
        // Ha CSAK SMS érhető el → rögtön küldünk kódot (rate-limited). Ha van TOTP is →
        // a user választ (SMS-hez külön /api/auth/mfa/sms/send hívás), így nincs felesleges SMS.
        let smsSentTo: string | undefined
        if (hasSms && !hasTotp && user.mfaPhone) {
          const sent = await sendOtp(user.id, user.mfaPhone)
          if (sent.ok) smsSentTo = sent.maskedPhone
        }
        return NextResponse.json({ mfaRequired: true, methods, smsSentTo }, { status: 200 })
      }
      // 2. lépés: a beküldött kód ellenőrzése a választott módszerrel (legacy: method nélkül → totp).
      const method: MfaMethod = parsed.data.mfaMethod ?? 'totp'
      const ok = await verifyMfaCode(user, code, method)
      if (!ok) {
        logger.warn('auth.login.mfa_fail', { traceId, userId: user.id })
        await audit({
          userId: user.id, actorEmail: user.email, action: 'LOGIN_FAIL',
          entity: 'User', entityId: user.id, details: { reason: 'mfa_invalid', mfaMethod: method },
          ip, userAgent: req.headers.get('user-agent'),
        })
        return NextResponse.json({ error: 'Érvénytelen hitelesítő kód.' }, { status: 401 })
      }
      mfaMethodUsed = method
    }

    // Regisztrációkor kért, de még be nem állított MFA felajánlása — egyszeri, első
    // sikeres bejelentkezéskor irányítjuk a beállítási képernyőre, utána töröljük a jelzőt.
    const mfaSetupSuggested = user.mfaSetupRequested && !hasTotp && !hasSms
    if (user.mfaSetupRequested) {
      await prisma.user.update({ where: { id: user.id }, data: { mfaSetupRequested: false } })
    }

    const token = await createSession(user.id, user.email, user.role, user.workshopId)
    const refresh = await issueRefreshToken(user.id, null, 'web')
    const response = NextResponse.json({ id: user.id, email: user.email, role: user.role, mfaSetupSuggested })
    response.cookies.set('szerviz_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: ACCESS_COOKIE_MAX_AGE,
      path: '/',
    })
    response.cookies.set(REFRESH_COOKIE, refresh.raw, refreshCookieOptions(refresh.expiresAt))

    logger.info('auth.login.success', { traceId, statusCode: 200, userId: user.id, latencyMs: getLatencyMs(startedAt) })
    await audit({
      userId: user.id,
      workshopId: user.workshopId ?? user.id,
      actorEmail: user.email,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      details: mfaMethodUsed ? { mfaMethod: mfaMethodUsed } : undefined,
      ip,
      userAgent: req.headers.get('user-agent'),
    })
    return response
  } catch (e: unknown) {
    logger.error('auth.login.error', {
      traceId, statusCode: 500,
      error: e instanceof Error ? e.message : 'unknown_error',
      latencyMs: getLatencyMs(startedAt),
    })
    return NextResponse.json({ error: 'Szerver hiba' }, { status: 500 })
  }
}
