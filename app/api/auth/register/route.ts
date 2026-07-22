import { NextRequest, NextResponse } from 'next/server'
import { randomUUID, createHash } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { UserRegistrationSchema } from '@/lib/schemas'
import { hashPassword } from '@/lib/password'
import { sendWelcomeEmail, sendVerificationEmail } from '@/lib/email'
import { logger } from '@/lib/observability/logger'
import { getLatencyMs, resolveTraceId } from '@/lib/observability/opentelemetry'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { getBoolFlag } from '@/lib/systemFlags'
import { audit } from '@/lib/audit'

function addCors(res: NextResponse, origin: string | null): NextResponse {
  const allowed = process.env.NODE_ENV === 'development'
    ? (origin || 'http://localhost:3000')
    : (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  res.headers.set('Access-Control-Allow-Origin', allowed)
  res.headers.set('Access-Control-Allow-Credentials', 'true')
  res.headers.set('Vary', 'Origin')
  return res
}

export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get('origin')
  const res = new NextResponse(null, { status: 204 })
  res.headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  return addCors(res, origin)
}

export async function POST(req: NextRequest) {
  const startedAt = performance.now()
  const traceId = resolveTraceId(req.headers)
  const origin = req.headers.get('origin')

  try {
    // Admin által letiltott regisztráció (SystemFlag)
    if (await getBoolFlag('REGISTRATION_DISABLED')) {
      return addCors(
        NextResponse.json(
          { error: 'Az új regisztráció jelenleg nem elérhető. Próbálja meg később.' },
          { status: 503 },
        ),
        origin,
      )
    }

    const clientIp = getClientIp(req)
    if (clientIp) {
      const limit = rateLimit(`register:ip:${clientIp}`, 5, 60 * 60_000)
      if (!limit.ok) {
        logger.warn('auth.register.rate_limited', { traceId, ip: clientIp })
        void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip: clientIp, details: { endpoint: '/api/auth/register', scope: 'ip' } })
        return addCors(
          NextResponse.json(
            { error: 'Túl sok regisztrációs kísérlet. Próbálja újra később.' },
            { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
          ),
          origin
        )
      }
    }

    const body = await req.json()
    const parsed = UserRegistrationSchema.safeParse(body)
    if (!parsed.success) {
      logger.warn('auth.register.validation_failed', {
        traceId, statusCode: 400,
        issues: parsed.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })),
        latencyMs: getLatencyMs(startedAt),
      })
      return addCors(
        NextResponse.json({ error: parsed.error.issues[0]?.message || 'Validációs hiba' }, { status: 400 }),
        origin
      )
    }

    const { email, password, name, company, phone, deviceFingerprint, mfaOptIn } = parsed.data
    const ip = getClientIp(req)
    const now = new Date()

    // ── Csalás-ellenőrzés: fingerprint vagy IP lejárt trial-hez kötve ─────────
    const fingerprintFilter = deviceFingerprint ? [{ deviceFingerprint }] : []
    const ipFilter = ip ? [{ registrationIp: ip }] : []
    const identifierFilters = [...fingerprintFilter, ...ipFilter]

    if (identifierFilters.length > 0) {
      // Csak az elmúlt 90 napban lejárt trial-öket blokkoljuk, hogy ne legyenek örökös tiltások
      const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
      const blocked = await prisma.user.findFirst({
        where: {
          AND: [
            { OR: identifierFilters },
            {
              subscription: {
                OR: [
                  { status: { in: ['EXPIRED', 'CANCELED'] }, updatedAt: { gt: ninetyDaysAgo } },
                  { status: 'TRIAL', trialEndsAt: { lt: now, gt: ninetyDaysAgo } },
                ],
              },
            },
          ],
        },
        select: { id: true },
      })

      if (blocked) {
        logger.warn('auth.register.device_blocked', { traceId, latencyMs: getLatencyMs(startedAt) })
        return addCors(
          NextResponse.json(
            { error: 'Erről az eszközről az ingyenes próbaidőszak már felhasználva lett.' },
            { status: 403 }
          ),
          origin
        )
      }
    }

    const passwordHash = hashPassword(password)
    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        company,
        phone,
        deviceFingerprint: deviceFingerprint ?? null,
        registrationIp: ip,
        mfaSetupRequested: mfaOptIn === true,
        subscription: {
          create: {
            plan: 'TRIAL',
            status: 'TRIAL',
            trialEndsAt,
          },
        },
      },
    })

    // Email verification token (24h). A DB-be SHA-256 hash kerül — a verify-email
    // endpoint is hash alapján keres. DB-leak esetén a tokenek nem használhatók fel.
    const emailVerifyToken = randomUUID()
    const emailVerifyTokenHash = createHash('sha256').update(emailVerifyToken).digest('hex')
    const emailVerifyTokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000)
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifyToken: emailVerifyTokenHash, emailVerifyTokenExpiry },
    })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    await Promise.all([
      sendWelcomeEmail(user.email, user.name, 30).catch(() => {}),
      sendVerificationEmail(user.email, user.name, `${appUrl}/api/auth/verify-email?token=${emailVerifyToken}`).catch(() => {}),
    ])

    // Nincs auto-session: a felhasználónak az email verifikálása után be kell jelentkeznie
    const response = addCors(
      NextResponse.json({ id: user.id, email: user.email }, { status: 201 }),
      origin
    )

    logger.info('auth.register.success', {
      traceId, statusCode: 201, userId: user.id, latencyMs: getLatencyMs(startedAt),
    })

    return response
  } catch (e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      logger.warn('auth.register.duplicate_email', { traceId, statusCode: 409, latencyMs: getLatencyMs(startedAt) })
      return addCors(NextResponse.json({ error: 'Ez az email cím már regisztrálva van.' }, { status: 409 }), origin)
    }
    logger.error('auth.register.error', {
      traceId, statusCode: 500,
      error: e instanceof Error ? e.message : 'unknown_error',
      latencyMs: getLatencyMs(startedAt),
    })
    return addCors(NextResponse.json({ error: 'Szerver hiba' }, { status: 500 }), origin)
  }
}
