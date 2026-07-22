import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { verifyPassword } from '@/lib/password'
import { clearBackupCodes } from '@/lib/mfaBackupCodes'
import { audit } from '@/lib/audit'
import { stepUpRateLimit, getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

const Schema = z.object({ password: z.string().min(1) })

// MFA (TOTP) kikapcsolása — a jelenlegi jelszó megerősítésével (érzékeny művelet).
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const limit = stepUpRateLimit('totp-disable', session.userId)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: session.userId,
      details: { endpoint: '/api/auth/totp/disable', scope: 'step-up' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok próbálkozás. Kérjük, próbáld újra később.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Jelszó megadása kötelező' }, { status: 400 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { passwordHash: true, mfaSmsEnabledAt: true, email: true, workshopId: true },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })

  if (!verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ error: 'Hibás jelszó.' }, { status: 400 })
  }

  await prisma.user.update({
    where: { id: session.userId },
    data: { totpSecret: null, totpEnabledAt: null },
  })

  // Ha ez volt az utolsó MFA-módszer (nincs SMS), a tartalék kódok feleslegesek → töröljük.
  if (!user.mfaSmsEnabledAt) {
    await clearBackupCodes(session.userId)
  }

  await audit({
    userId: session.userId,
    workshopId: user.workshopId ?? session.userId,
    actorEmail: user.email,
    action: 'MFA_DISABLED',
    entity: 'User',
    entityId: session.userId,
    details: { method: 'totp' },
  })

  return NextResponse.json({ ok: true })
}
