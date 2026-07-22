import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { verifyPassword } from '@/lib/password'
import { isSmsConfigured, normalizeHungarianPhone } from '@/lib/sms'
import { sendOtp } from '@/lib/mfaOtp'
import { stepUpRateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// H3 (step-up auth): új MFA-módszer hozzáadása érzékeny — jelszót kérünk, szimmetrikusan a disable-lel.
const Schema = z.object({
  phone: z.string().min(1, 'Telefonszám megadása kötelező'),
  password: z.string().min(1, 'Jelszó megadása kötelező'),
})

// SMS-MFA beállításának indítása: telefonszám igazolás OTP-vel. A szám CSAK akkor mentődik
// (pending: mfaPhone kitöltve, de mfaPhoneVerifiedAt null), ha az SMS ténylegesen kiment.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const limit = stepUpRateLimit('sms-setup', session.userId)
  if (!limit.ok) {
    void audit({
      userId: session.userId, actorEmail: session.email, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: session.userId,
      details: { endpoint: '/api/auth/mfa/sms/setup', scope: 'step-up' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok próbálkozás. Kérjük, próbáld újra később.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Hiányzó adatok' }, { status: 400 })

  if (!isSmsConfigured()) {
    return NextResponse.json(
      { error: 'Az SMS-szolgáltatás jelenleg nem elérhető. Válaszd az authenticator alkalmazást.' },
      { status: 400 },
    )
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { passwordHash: true, mfaSmsEnabledAt: true },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })
  if (!verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ error: 'Hibás jelszó.' }, { status: 400 })
  }
  if (user.mfaSmsEnabledAt) {
    return NextResponse.json({ error: 'Az SMS-MFA már aktív. Előbb kapcsold ki.' }, { status: 409 })
  }

  const phone = normalizeHungarianPhone(parsed.data.phone)
  if (!phone) return NextResponse.json({ error: 'Érvénytelen telefonszám.' }, { status: 400 })

  // Előbb KÜLDÜNK: ha az SMS nem megy ki, sem a telefon, sem az OTP-állapot nem mentődik.
  const res = await sendOtp(session.userId, phone)
  if (!res.ok) {
    if (res.error === 'sms_unavailable') {
      return NextResponse.json(
        { error: 'Az SMS nem küldhető ki. Válaszd az authenticator alkalmazást.' },
        { status: 400 },
      )
    }
    const msg = res.error === 'cooldown' ? 'Túl gyakori küldés, várj egy kicsit.' : 'Túl sok kérés, próbáld később.'
    return NextResponse.json(
      { error: msg },
      { status: 429, headers: res.retryAfterSec ? { 'Retry-After': String(res.retryAfterSec) } : undefined },
    )
  }

  // Sikeres küldés után rögzítjük a pending telefonszámot.
  await prisma.user.update({
    where: { id: session.userId },
    data: { mfaPhone: phone, mfaPhoneVerifiedAt: null },
  })

  return NextResponse.json({ ok: true, maskedPhone: res.maskedPhone })
}
