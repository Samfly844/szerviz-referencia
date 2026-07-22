import { NextRequest, NextResponse } from 'next/server'
import { randomUUID, createHash } from 'crypto'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { hashPassword } from '@/lib/password'
import { sendWelcomeEmail, sendVerificationEmail } from '@/lib/email'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import { issueApiToken } from '@/lib/apiTokens'
import { StrongPassword } from '@/lib/schemas'
import { mobileCors } from '@/lib/mobileCors'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req)
}

export async function POST(req: NextRequest) {
  try {
    // Rate limit — ugyanaz a kulcs, mint a web register-nél (/api/auth/register),
    // hogy a tömeges fiók-létrehozás ne legyen szétoszthato web és mobil között.
    const ip = getClientIp(req)
    const limit = rateLimit(`register:ip:${ip}`, 5, 60 * 60_000)
    if (!limit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/mobile/auth/register', scope: 'ip' } })
      return cors(NextResponse.json(
        { hiba: 'Túl sok regisztrációs kísérlet. Próbálja újra később.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
      ), req)
    }

    const { email, password, nev, telefon, ceg } = await req.json()

    if (!email || !password || !nev) {
      return cors(NextResponse.json({ hiba: 'Név, email és jelszó kötelező!' }, { status: 400 }), req)
    }
    // Egységes erős jelszó-policy (web-bel azonos: min 12 + komplexitás).
    if (!StrongPassword.safeParse(String(password)).success) {
      return cors(NextResponse.json(
        { hiba: 'Gyenge jelszó: min. 12 karakter, kis- és nagybetű, szám, speciális karakter.' },
        { status: 400 },
      ), req)
    }

    const passwordHash = hashPassword(String(password))
    const trialEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

    const user = await prisma.user.create({
      data: {
        email: String(email).toLowerCase(),
        passwordHash,
        name: String(nev),
        phone: telefon ? String(telefon) : null,
        company: ceg ? String(ceg) : null,
        subscription: { create: { plan: 'TRIAL', status: 'TRIAL', trialEndsAt } },
      },
    })

    const emailVerifyToken = randomUUID()
    const emailVerifyTokenHash = createHash('sha256').update(emailVerifyToken).digest('hex')
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifyToken: emailVerifyTokenHash,
        emailVerifyTokenExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    await Promise.all([
      sendWelcomeEmail(user.email, user.name, 30).catch(() => {}),
      sendVerificationEmail(user.email, user.name, `${appUrl}/api/auth/verify-email?token=${emailVerifyToken}`).catch(() => {}),
    ])

    const deviceId = req.headers.get('x-device-id')
    const rawToken = await issueApiToken(user.id, deviceId, 'mobilapp')

    return cors(NextResponse.json({
      token: rawToken,
      userId: user.id,
      email: user.email,
      nev: user.name ?? '',
    }, { status: 201 }), req)
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return cors(NextResponse.json({ hiba: 'Ez az email cím már regisztrálva van.' }, { status: 409 }), req)
    }
    return cors(NextResponse.json({ hiba: 'Szerver hiba' }, { status: 500 }), req)
  }
}
