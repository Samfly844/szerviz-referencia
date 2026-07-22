import { NextRequest, NextResponse } from 'next/server'
import { randomUUID, createHash } from 'crypto'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { sendVerificationEmail } from '@/lib/email'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export async function POST(req: NextRequest) {
  // Rate limit (M4): unauth POST volt eddig rate limit nélkül → email-spam vektor.
  const ip = getClientIp(req)
  const ipLimit = rateLimit(`resend-verify:ip:${ip}`, 5, 60 * 60_000)
  if (!ipLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/auth/resend-verification', scope: 'ip' } })
    return NextResponse.json(
      { error: 'Túl sok kérelem. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } },
    )
  }

  const session = await getSession()

  let userId: string | null = session?.userId ?? null
  let email: string | null = null
  let name: string | null = null

  if (!userId) {
    let body: { email?: unknown } = {}
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
    }
    const inputEmail = typeof body.email === 'string' ? body.email.toLowerCase().trim() : null
    if (!inputEmail) {
      return NextResponse.json({ error: 'Email cím szükséges' }, { status: 400 })
    }
    // Per-email rate limit — spam ellen.
    const emailLimit = rateLimit(`resend-verify:email:${inputEmail}`, 3, 60 * 60_000)
    if (!emailLimit.ok) {
      void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: inputEmail, ip, details: { endpoint: '/api/auth/resend-verification', scope: 'email' } })
      return NextResponse.json({ ok: true })
    }
    const user = await prisma.user.findUnique({
      where: { email: inputEmail },
      select: { id: true, email: true, name: true, emailVerifiedAt: true },
    })
    // Enumeration védelem: ismeretlen email és már-verifikált email is ugyanazt a választ adja.
    if (!user || user.emailVerifiedAt) {
      return NextResponse.json({ ok: true })
    }
    userId = user.id
    email = user.email
    name = user.name
  } else {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true, emailVerifiedAt: true },
    })
    if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
    if (user.emailVerifiedAt) {
      return NextResponse.json({ error: 'Az email-cím már meg van erősítve' }, { status: 409 })
    }
    email = user.email
    name = user.name
  }

  const token = randomUUID()
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000)

  await prisma.user.update({
    where: { id: userId },
    data: { emailVerifyToken: tokenHash, emailVerifyTokenExpiry: expiry },
  })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  await sendVerificationEmail(email!, name, `${appUrl}/api/auth/verify-email?token=${token}`)
    .catch(() => {})

  return NextResponse.json({ ok: true })
}
