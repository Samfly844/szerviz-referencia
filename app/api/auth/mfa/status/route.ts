import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { isSmsConfigured } from '@/lib/sms'
import { maskPhone } from '@/lib/mfaOtp'

export const dynamic = 'force-dynamic'

// Összevont MFA-státusz a Beállítások panelhez és a regisztrációs onboardinghoz.
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      totpEnabledAt: true,
      totpSecret: true,
      mfaSmsEnabledAt: true,
      mfaPhone: true,
      mfaPhoneVerifiedAt: true,
      mfaBackupCodes: true,
    },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })

  return NextResponse.json({
    totpEnabled: !!user.totpEnabledAt,
    totpPending: !!user.totpSecret && !user.totpEnabledAt,
    smsEnabled: !!user.mfaSmsEnabledAt,
    smsPending: !!user.mfaPhone && !user.mfaPhoneVerifiedAt,
    smsAvailable: isSmsConfigured(),
    phoneMasked: user.mfaSmsEnabledAt && user.mfaPhone ? maskPhone(user.mfaPhone) : null,
    backupCodesRemaining: user.mfaBackupCodes?.length ?? 0,
  })
}
