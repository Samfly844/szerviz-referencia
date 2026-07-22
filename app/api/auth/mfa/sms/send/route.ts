import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { verifyPasswordSafe } from '@/lib/password'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { sendOtp } from '@/lib/mfaOtp'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// Login KÖZBENI SMS-kód küldés/újraküldés. Nincs session (a 2. lépés előtt vagyunk),
// ezért a jelszót ÚJRA-ellenőrizzük (konstans-idő, enumeráció ellen). A szám MINDIG a
// tárolt mfaPhone — sosem a kliensből jön → toll-fraud kizárva.
const Schema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1),
})

export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const userAgent = req.headers.get('user-agent')
  const ipLimit = rateLimit(`login:ip:${ip}`, 10, 5 * 60_000)
  if (!ipLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, userAgent, details: { endpoint: '/api/auth/mfa/sms/send', scope: 'ip' } })
    return NextResponse.json(
      { error: 'Túl sok kérés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const { email, password } = parsed.data

  const sendLimit = rateLimit(`mfa:login:send:${email}`, 3, 10 * 60_000)
  if (!sendLimit.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', actorEmail: email, ip, userAgent, details: { endpoint: '/api/auth/mfa/sms/send', scope: 'email' } })
    return NextResponse.json(
      { error: 'Túl sok kódkérés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(sendLimit.retryAfterSec) } },
    )
  }

  const user = await prisma.user.findUnique({ where: { email } })
  // Konstans-idejű jelszó-ellenőrzés (DUMMY_HASH nem létező usernél).
  const passwordOk = verifyPasswordSafe(password, user?.passwordHash)
  if (!user || !passwordOk) {
    void audit({ action: 'LOGIN_FAIL', entity: 'User', actorEmail: email, ip, details: { reason: 'mfa_send_bad_password' } })
    return NextResponse.json({ error: 'Hibás email cím vagy jelszó.' }, { status: 401 })
  }
  if (user.deactivatedAt) {
    return NextResponse.json({ error: 'A fiók nem elérhető.' }, { status: 403 })
  }
  if (!user.mfaSmsEnabledAt || !user.mfaPhone) {
    return NextResponse.json({ error: 'Ehhez a fiókhoz nincs SMS-hitelesítés.' }, { status: 400 })
  }

  const res = await sendOtp(user.id, user.mfaPhone)
  if (!res.ok) {
    if (res.error === 'sms_unavailable') {
      return NextResponse.json({ error: 'Az SMS jelenleg nem küldhető. Használj másik módszert.' }, { status: 400 })
    }
    const msg = res.error === 'cooldown' ? 'Túl gyakori küldés, várj egy kicsit.' : 'Túl sok kódkérés, próbáld később.'
    return NextResponse.json(
      { error: msg },
      { status: 429, headers: res.retryAfterSec ? { 'Retry-After': String(res.retryAfterSec) } : undefined },
    )
  }

  return NextResponse.json({ ok: true, smsSentTo: res.maskedPhone })
}
