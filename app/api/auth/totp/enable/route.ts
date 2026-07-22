import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { verifyTotpCode } from '@/lib/totp'
import { decryptSecret } from '@/lib/secretBox'
import { generateBackupCodes } from '@/lib/mfaBackupCodes'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

const Schema = z.object({ code: z.string().min(6).max(8) })

// A setupkor generált (pending) secret megerősítése egy érvényes kóddal → MFA bekapcsolása.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Hiányzó kód' }, { status: 400 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { totpSecret: true, totpEnabledAt: true, mfaBackupCodes: true, email: true, workshopId: true },
  })
  if (!user?.totpSecret || user.totpEnabledAt) {
    return NextResponse.json({ error: 'Nincs folyamatban lévő MFA-beállítás.' }, { status: 400 })
  }

  const secret = decryptSecret(user.totpSecret)
  if (!secret || !verifyTotpCode(secret, parsed.data.code)) {
    return NextResponse.json({ error: 'Érvénytelen kód. Próbáld újra.' }, { status: 400 })
  }

  const now = new Date()
  await prisma.user.update({
    where: { id: session.userId },
    data: { totpEnabledAt: now },
  })

  // Tartalék kódok generálása, ha még nincsenek ("nincs MFA" → "van MFA" átmenet).
  // A közös generátor: ugyanazok a kódok érvényesek TOTP- és SMS-módszerrel is.
  let backupCodes: string[] | undefined
  if ((user.mfaBackupCodes?.length ?? 0) === 0) {
    const { plain, hashes } = generateBackupCodes()
    await prisma.user.update({
      where: { id: session.userId },
      data: { mfaBackupCodes: hashes, mfaBackupCodesGeneratedAt: now },
    })
    backupCodes = plain
  }

  await audit({
    userId: session.userId,
    workshopId: user.workshopId ?? session.userId,
    actorEmail: user.email,
    action: 'MFA_ENABLED',
    entity: 'User',
    entityId: session.userId,
    details: { method: 'totp' },
  })

  return NextResponse.json({ ok: true, backupCodes })
}
