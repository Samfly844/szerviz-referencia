import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'crypto'
import prisma from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const token = new URL(req.url).searchParams.get('token')
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  if (!token) {
    return NextResponse.redirect(`${appUrl}/verify-email-pending?error=missing`)
  }

  // A DB-ben a token SHA-256 hash-e van — itt is hash alapján keresünk.
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const user = await prisma.user.findFirst({
    where: { emailVerifyToken: tokenHash },
    select: { id: true, emailVerifyTokenExpiry: true, emailVerifiedAt: true },
  })

  if (!user) {
    return NextResponse.redirect(`${appUrl}/verify-email-pending?error=invalid`)
  }

  if (user.emailVerifiedAt) {
    return NextResponse.redirect(`${appUrl}/dashboard?verified=already`)
  }

  if (!user.emailVerifyTokenExpiry || user.emailVerifyTokenExpiry < new Date()) {
    return NextResponse.redirect(`${appUrl}/verify-email-pending?error=expired`)
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifiedAt: new Date(),
      emailVerifyToken: null,
      emailVerifyTokenExpiry: null,
    },
  })

  return NextResponse.redirect(`${appUrl}/dashboard?verified=1`)
}
