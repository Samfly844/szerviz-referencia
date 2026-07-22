import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession, invalidatePasswordCache } from '@/lib/session'
import { hashPassword, verifyPassword } from '@/lib/password'
import { revokeUserApiTokens } from '@/lib/apiTokens'
import { revokeUserRefreshTokens } from '@/lib/refreshTokens'
import { StrongPassword } from '@/lib/schemas'
import { stepUpRateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

const PasswordChangeSchema = z.object({
  current: z.string().min(1),
  new: StrongPassword,
})

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const limit = stepUpRateLimit('password-change', session.userId)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: session.userId,
      details: { endpoint: '/api/auth/password', scope: 'step-up' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok próbálkozás. Kérjük, próbáld újra később.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  const body = await req.json()
  const parsed = PasswordChangeSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })

  if (!verifyPassword(parsed.data.current, user.passwordHash)) {
    return NextResponse.json({ error: 'A jelenlegi jelszó helytelen.' }, { status: 400 })
  }

  const now = new Date()
  await prisma.user.update({
    where: { id: session.userId },
    data: {
      passwordHash: hashPassword(parsed.data.new),
      passwordChangedAt: now,
    },
  })

  // Azonnali cache törlés — a web JWT-k a következő kéréstől érvénytelenek lesznek
  invalidatePasswordCache(session.userId)
  // A mobil API tokenek + web refresh tokenek is visszavonva — minden régi session kiesik.
  await revokeUserApiTokens(session.userId)
  await revokeUserRefreshTokens(session.userId)

  return NextResponse.json({ ok: true })
}
