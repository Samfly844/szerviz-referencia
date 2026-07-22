import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { verifyPassword } from '@/lib/password'
import { generateBackupCodes } from '@/lib/mfaBackupCodes'
import { audit } from '@/lib/audit'
import { stepUpRateLimit, getClientIp } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'

const Schema = z.object({ password: z.string().min(1) })

// Új tartalék kód készlet — jelszó megerősítéssel. A régi kódok azonnal érvénytelenek.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const limit = stepUpRateLimit('backup-codes-regenerate', session.userId)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: session.userId,
      details: { endpoint: '/api/auth/mfa/backup-codes/regenerate', scope: 'step-up' },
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
    select: { passwordHash: true, totpEnabledAt: true, mfaSmsEnabledAt: true, email: true, workshopId: true },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  if (!verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ error: 'Hibás jelszó.' }, { status: 400 })
  }
  // Tartalék kódnak csak akkor van értelme, ha van legalább egy aktív MFA-módszer.
  if (!user.totpEnabledAt && !user.mfaSmsEnabledAt) {
    return NextResponse.json({ error: 'Előbb kapcsolj be egy MFA-módszert.' }, { status: 400 })
  }

  const { plain, hashes } = generateBackupCodes()
  await prisma.user.update({
    where: { id: session.userId },
    data: { mfaBackupCodes: hashes, mfaBackupCodesGeneratedAt: new Date() },
  })

  await audit({
    userId: session.userId,
    workshopId: user.workshopId ?? session.userId,
    actorEmail: user.email,
    action: 'UPDATE',
    entity: 'User',
    entityId: session.userId,
    details: { kind: 'BACKUP_CODES_REGENERATED' },
  })

  return NextResponse.json({ ok: true, backupCodes: plain })
}
