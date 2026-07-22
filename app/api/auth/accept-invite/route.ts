import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { hashPassword } from '@/lib/password'
import { createSession, setSessionCookie, REFRESH_COOKIE, refreshCookieOptions, ACCESS_COOKIE_MAX_AGE } from '@/lib/session'
import { issueRefreshToken } from '@/lib/refreshTokens'
import { z } from 'zod'
import { StrongPassword } from '@/lib/schemas'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

const AcceptSchema = z.object({
  token: z.string().min(1),
  name: z.string().min(2, 'Legalább 2 karakter szükséges'),
  password: StrongPassword,
})

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')
  if (!token) return NextResponse.json({ error: 'Hiányzó token' }, { status: 400 })

  const invite = await prisma.employeeInvite.findUnique({
    where: { token },
    include: { owner: { select: { name: true, company: true } } },
  })

  if (!invite || invite.usedAt || invite.expiresAt < new Date()) {
    return NextResponse.json({ error: 'A meghívó érvénytelen vagy lejárt.' }, { status: 410 })
  }

  return NextResponse.json({
    email: invite.email,
    role: invite.role,
    ownerName: invite.owner.name,
    workshopName: invite.owner.company,
  })
}

export async function POST(req: NextRequest) {
  // IP rate limit: 10/h — invite token brute-force védelem (M4).
  const ip = getClientIp(req)
  const ipLimit = rateLimit(`accept-invite:ip:${ip}`, 10, 60 * 60_000)
  if (!ipLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/auth/accept-invite', scope: 'ip' } })
    return NextResponse.json(
      { error: 'Túl sok kérelem. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } },
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }
  const parsed = AcceptSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { token, name, password } = parsed.data

  const invite = await prisma.employeeInvite.findUnique({ where: { token } })
  if (!invite || invite.usedAt || invite.expiresAt < new Date()) {
    return NextResponse.json({ error: 'A meghívó érvénytelen vagy lejárt.' }, { status: 410 })
  }

  const existing = await prisma.user.findUnique({ where: { email: invite.email } })
  if (existing) {
    return NextResponse.json({ error: 'Ez az email cím már foglalt.' }, { status: 409 })
  }

  const passwordHash = hashPassword(password)

  const user = await prisma.user.create({
    data: {
      email: invite.email,
      passwordHash,
      name,
      role: invite.role,
      workshopId: invite.ownerId,
      emailVerifiedAt: new Date(),
    },
  })

  await prisma.employeeInvite.update({ where: { id: invite.id }, data: { usedAt: new Date() } })

  void audit({
    userId: user.id,
    workshopId: user.workshopId ?? user.id,
    actorEmail: user.email,
    action: 'INVITE_ACCEPT',
    entity: 'EmployeeInvite',
    entityId: invite.id,
    ip,
  })

  const sessionToken = await createSession(user.id, user.email, user.role, user.workshopId)
  const refresh = await issueRefreshToken(user.id, null, 'web')
  const response = NextResponse.json({ id: user.id, email: user.email, role: user.role }, { status: 201 })
  await setSessionCookie(sessionToken)
  response.cookies.set('szerviz_session', sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: ACCESS_COOKIE_MAX_AGE,
    path: '/',
  })
  response.cookies.set(REFRESH_COOKIE, refresh.raw, refreshCookieOptions(refresh.expiresAt))

  return response
}
