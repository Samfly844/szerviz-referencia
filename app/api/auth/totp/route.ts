import { NextResponse } from 'next/server'
import QRCode from 'qrcode'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { generateTotpSecret, buildOtpauthUrl } from '@/lib/totp'
import { encryptSecret } from '@/lib/secretBox'

export const dynamic = 'force-dynamic'

// MFA státusz: be van-e kapcsolva, illetve folyamatban van-e a beállítás.
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { totpEnabledAt: true, totpSecret: true },
  })
  return NextResponse.json({
    enabled: !!user?.totpEnabledAt,
    pending: !!user?.totpSecret && !user?.totpEnabledAt,
  })
}

// Setup indítása: új (még meg nem erősített) secret + QR. A totpEnabledAt null marad,
// amíg a felhasználó az enable végponton egy kóddal meg nem erősíti.
export async function POST() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true, totpEnabledAt: true },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  if (user.totpEnabledAt) {
    return NextResponse.json({ error: 'Az MFA már aktív. Előbb kapcsold ki.' }, { status: 409 })
  }

  const secret = generateTotpSecret()
  await prisma.user.update({
    where: { id: session.userId },
    data: { totpSecret: encryptSecret(secret), totpEnabledAt: null },
  })

  const otpauthUrl = buildOtpauthUrl(secret, user.email)
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl)

  // A nyers secretet csak most adjuk vissza (manuális beírás / QR).
  return NextResponse.json({ secret, otpauthUrl, qrDataUrl })
}
