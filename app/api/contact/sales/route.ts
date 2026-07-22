import { NextRequest, NextResponse } from 'next/server'
import { getAdminEmailWhitelist } from '@/lib/adminAuth'
import { sendSalesContactEmail } from '@/lib/email'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { SalesContactSchema } from '@/lib/schemas'
import { audit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

// Sales-címzett: dedikált SALES_EMAIL/SUPPORT_EMAIL, vagy az első admin email.
function getSalesRecipient(): string | null {
  const explicit = process.env.SALES_EMAIL?.trim() || process.env.SUPPORT_EMAIL?.trim()
  if (explicit) return explicit
  const [first] = getAdminEmailWhitelist()
  return first ?? null
}

// Publikus Enterprise lead capture (pricing → "Kapcsolatfelvétel"). Nincs auth, csak IP rate limit.
export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const rl = rateLimit(`sales-contact:${ip}`, 5, 60 * 60_000) // 5 / óra
  if (!rl.ok) {
    void audit({ action: 'RATE_LIMIT_BREACH', entity: 'User', ip, userAgent: req.headers.get('user-agent'), details: { endpoint: '/api/contact/sales' } })
    return NextResponse.json(
      { error: 'Túl sok kérés. Kérjük, próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    )
  }

  const body = await req.json().catch(() => ({}))
  const parsed = SalesContactSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Érvénytelen adat' }, { status: 400 })
  }

  const to = getSalesRecipient()
  if (!to) {
    // Nincs hová küldeni — ne áltassuk a felhasználót sikerrel.
    return NextResponse.json({ error: 'A kapcsolatfelvétel jelenleg nem elérhető. Kérjük, írjon nekünk emailben.' }, { status: 503 })
  }

  const { name, email, phone, company, message } = parsed.data
  try {
    await sendSalesContactEmail({
      to,
      name,
      email,
      phone: phone || undefined,
      company: company || undefined,
      message: message || undefined,
    })
  } catch (e) {
    console.error('[sales contact email]', e)
    return NextResponse.json({ error: 'Nem sikerült elküldeni. Kérjük, próbálja újra.' }, { status: 502 })
  }

  return NextResponse.json({ ok: true })
}
