import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { hashPassword } from '@/lib/password'
import { invalidatePasswordCache } from '@/lib/session'
import { revokeUserApiTokens } from '@/lib/apiTokens'
import { revokeUserRefreshTokens } from '@/lib/refreshTokens'
import { StrongPassword } from '@/lib/schemas'

const ResetPasswordSchema = z.object({
  token: z.string().min(1),
  password: StrongPassword,
})

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }

  const parsed = ResetPasswordSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Érvénytelen adatok' }, { status: 400 })
  }

  const { token, password } = parsed.data
  const tokenHash = createHash('sha256').update(token).digest('hex')

  // A DB-ben hashelt token van eltárolva — itt is hash alapján keresünk.
  const user = await prisma.user.findFirst({
    where: { passwordResetToken: tokenHash },
    select: { id: true, passwordResetTokenExpiry: true },
  })

  if (!user) {
    return NextResponse.json({ error: 'Érvénytelen vagy lejárt visszaállítási link' }, { status: 400 })
  }

  if (!user.passwordResetTokenExpiry || user.passwordResetTokenExpiry < new Date()) {
    return NextResponse.json({ error: 'A visszaállítási link lejárt. Kérjen újat.' }, { status: 400 })
  }

  const now = new Date()
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: hashPassword(password),
      passwordChangedAt: now,
      passwordResetToken: null,
      passwordResetTokenExpiry: null,
    },
  })

  // Azonnali session invalidáció (web JWT + mobil API tokenek + web refresh tokenek)
  invalidatePasswordCache(user.id)
  await revokeUserApiTokens(user.id)
  await revokeUserRefreshTokens(user.id)

  return NextResponse.json({ ok: true })
}
