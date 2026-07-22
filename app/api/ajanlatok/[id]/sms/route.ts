import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { sendSms, buildAjanlatSms } from '@/lib/sms'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'
import { z } from 'zod'

const SmsSchema = z.object({
  phone: z.string().min(6).max(30),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('ajanlat:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  // Költség-védelem: a kimenő SMS valós pénzbe kerül. Per-workshop limit a
  // runaway-loop / kompromittált session általi spam ellen — a normál használatot
  // bőven elbírja (20 SMS / 5 perc), de egy elszabadult ciklust azonnal megfog.
  const smsLimit = rateLimit(`ajanlat:sms:${userId}`, 20, 5 * 60_000)
  if (!smsLimit.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'Ajanlat', entityId: id,
      details: { endpoint: '/api/ajanlatok/[id]/sms', scope: 'sms-cost' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return NextResponse.json(
      { error: 'Túl sok SMS-küldés rövid időn belül. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(smsLimit.retryAfterSec) } },
    )
  }

  const [ajanlat, user] = await Promise.all([
    prisma.ajanlat.findFirst({
      where: { id, userId },
      select: { id: true, ugyfelNev: true, publicToken: true, rendszam: true, statusz: true },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { company: true, name: true } }),
  ])
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 }) }
  const parsed = SmsSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Telefonszám hiányzik' }, { status: 400 })

  const publicUrl = `${process.env.NEXT_PUBLIC_APP_URL}/ajanlat/${ajanlat.publicToken}`
  const message = buildAjanlatSms({
    ugyfelNev: ajanlat.ugyfelNev,
    publicUrl,
    szervizNev: user?.company ?? user?.name ?? undefined,
    rendszam: ajanlat.rendszam ?? undefined,
  })

  const result = await sendSms({ to: parsed.data.phone, message })

  if (!result.success && !result.skipped) {
    return NextResponse.json({ error: result.error || 'SMS küldés sikertelen' }, { status: 502 })
  }

  // Jelöljük kiküldöttnek, ha még DRAFT
  if (ajanlat.statusz === 'DRAFT') {
    await prisma.ajanlat.update({ where: { id }, data: { statusz: 'KIKULVE' } })
  }

  return NextResponse.json({ ok: true, skipped: result.skipped ?? false, provider: result.provider })
}
