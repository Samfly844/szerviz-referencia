import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { verifyOtp } from '@/lib/mfaOtp'
import { generateBackupCodes } from '@/lib/mfaBackupCodes'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

const Schema = z.object({ code: z.string().min(4).max(8) })

// A setupkor kiküldött OTP megerősítése → SMS-MFA bekapcsolása (verifikáció-kapuzott).
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Hiányzó kód' }, { status: 400 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { mfaPhone: true, mfaSmsEnabledAt: true, mfaBackupCodes: true, email: true, workshopId: true },
  })
  if (!user?.mfaPhone) {
    return NextResponse.json({ error: 'Nincs folyamatban lévő SMS-beállítás.' }, { status: 400 })
  }
  if (user.mfaSmsEnabledAt) {
    return NextResponse.json({ error: 'Az SMS-MFA már aktív.' }, { status: 400 })
  }

  const res = await verifyOtp(session.userId, parsed.data.code)
  if (!res.ok) {
    if (res.error === 'expired') return NextResponse.json({ error: 'A kód lejárt. Kérj újat.' }, { status: 400 })
    if (res.error === 'too_many_attempts') {
      return NextResponse.json({ error: 'Túl sok hibás próbálkozás. Kérj új kódot.' }, { status: 429 })
    }
    return NextResponse.json({ error: 'Érvénytelen kód. Próbáld újra.' }, { status: 400 })
  }

  const now = new Date()
  await prisma.user.update({
    where: { id: session.userId },
    data: { mfaPhoneVerifiedAt: now, mfaSmsEnabledAt: now },
  })

  // Tartalék kódok generálása, ha még nincsenek ("nincs MFA" → "van MFA" átmenet).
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
    details: { method: 'sms' },
  })

  return NextResponse.json({ ok: true, backupCodes })
}
