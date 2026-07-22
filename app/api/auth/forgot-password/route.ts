import { NextRequest, NextResponse } from 'next/server'
import { randomBytes, createHash } from 'crypto'
import prisma from '@/lib/prisma'
import { sendPasswordResetEmail } from '@/lib/email'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const ipLimit = rateLimit(`forgot:ip:${ip}`, 5, 60 * 60_000)
  if (!ipLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, details: { endpoint: '/api/auth/forgot-password', scope: 'ip' } })
    return NextResponse.json(
      { error: 'Túl sok kérelem. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
    )
  }

  let email: string
  try {
    const body = await req.json()
    email = typeof body.email === 'string' ? body.email.toLowerCase().trim() : ''
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }

  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Érvénytelen email cím' }, { status: 400 })
  }

  // Per-email rate limit — spam védelem (silent OK: ne szivárogjon az info)
  const emailLimit = rateLimit(`forgot:email:${email}`, 3, 60 * 60_000)
  if (!emailLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: email, ip, details: { endpoint: '/api/auth/forgot-password', scope: 'email' } })
    return NextResponse.json({ ok: true })
  }

  // Biztonsági okokból mindig OK-t adunk vissza (nem fedhetjük fel, hogy az email létezik-e)
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true },
  })

  if (user) {
    const token = randomBytes(32).toString('hex')
    const tokenHash = createHash('sha256').update(token).digest('hex')
    const expiry = new Date(Date.now() + 60 * 60 * 1000) // 1 óra

    // Csak a hash kerül DB-be. Ha a DB kompromittálódik, a tokenek nem használhatók fel.
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetToken: tokenHash, passwordResetTokenExpiry: expiry },
    })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    await sendPasswordResetEmail(user.email, user.name, `${appUrl}/reset-password?token=${token}`)
      .catch((err) => console.error('[forgot-password] email send failed:', err))
  }

  return NextResponse.json({ ok: true })
}
