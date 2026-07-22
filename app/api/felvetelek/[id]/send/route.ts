import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSubscription, canAccess } from '@/lib/plan'
import { sendFelvetelEmail } from '@/lib/email'
import { sendSms, buildFelvetelSms } from '@/lib/sms'
import { generateFelvetelToken } from '@/lib/publicToken'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import { rateLimit } from '@/lib/rateLimit'
import { audit } from '@/lib/audit'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('felvetel:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'videocheck')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const { id } = await params
  const [f, user] = await Promise.all([
    prisma.felvetel.findUnique({ where: { id, userId: ownerId } }),
    prisma.user.findUnique({
      where: { id: ownerId },
      select: { email: true, phone: true, name: true, company: true },
    }),
  ])

  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  if (!f.ugyfelEmail && !f.ugyfelTelefon) {
    return NextResponse.json({ error: 'Az ügyfélnek nincs megadott email címe vagy telefonszáma' }, { status: 400 })
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const token = generateFelvetelToken(session.userId, id)
  const elfogadUrl = `${appUrl}/felvetel/${id}/valasz?token=${token}&valasz=elfogadva`
  const elutasitUrl = `${appUrl}/felvetel/${id}/valasz?token=${token}&valasz=elutasitva`
  const szervizNev = user?.company ?? user?.name ?? undefined

  const fAny = f as Record<string, unknown>
  const ajanlat = fAny.ajanlat
    ? (JSON.parse(fAny.ajanlat as string) as {
        osszeg?: number
        leiras?: string
        ervenyesig?: string
        tetelek?: { leiras: string; osszeg: number }[]
      })
    : null

  let emailSent = false
  if (f.ugyfelEmail) {
    const fajlok = f.fajlok ? (JSON.parse(f.fajlok) as Array<{ url: string; tipus: string }>) : []
    const trackedFajlok = fajlok.map(file => ({
      ...file,
      trackedUrl: `${appUrl}/api/public/track-file?id=${id}&token=${token}&url=${encodeURIComponent(file.url)}`,
    }))

    const result = await sendFelvetelEmail({
      to: f.ugyfelEmail,
      rendszam: f.rendszam,
      ugyfelNev: f.ugyfelNev,
      fajlok: trackedFajlok,
      megjegyzes: f.megjegyzes,
      ajanlat,
      keszito: {
        email: user?.email,
        phone: user?.phone,
        name: user?.name ?? user?.company ?? undefined,
      },
      // Szerviz neve a bizalmi feladó-névhez/fejléchez: company → name fallback.
      szervizNev,
      elfogadUrl,
      elutasitUrl,
    })

    if (result.error) {
      return NextResponse.json({ error: result.error.message }, { status: 500 })
    }
    emailSent = true
  }

  // SMS best-effort: ha nincs telefon, rate-limitelt vagyunk, vagy a provider
  // nincs bekapcsolva, az email-küldés attól sikeres marad — az SMS csak kiegészíti.
  let smsSent = false
  if (f.ugyfelTelefon) {
    const smsLimit = rateLimit(`felvetel:sms:${ownerId}`, 20, 5 * 60_000)
    if (!smsLimit.ok) {
      // Szándékos soft-fail (a komment szerint az email-küldés ettől sikeres marad) —
      // a válasz-viselkedést NEM változtatjuk, de a breach eddig kétszeresen láthatatlan
      // volt (se 429, se audit). Lásd ws2-coverage-audit.md 1.3 tábla.
      void audit({
        userId: ownerId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: ownerId,
        details: { endpoint: '/api/felvetelek/[id]/send', scope: 'sms-soft-fail' },
      })
    }
    if (smsLimit.ok) {
      const message = buildFelvetelSms({
        ugyfelNev: f.ugyfelNev,
        rendszam: f.rendszam,
        publicUrl: elfogadUrl,
        szervizNev,
        vanAjanlat: !!ajanlat,
      })
      const smsResult = await sendSms({ to: f.ugyfelTelefon, message })
      smsSent = smsResult.success && !smsResult.skipped
    }
  }

  await prisma.felvetel.update({
    where: { id },
    // kuldesDatum + számláló nullázás: az ajánlat-követés (follow-up cron) innen indul.
    // Újraküldéskor újraindul a követési ciklus.
    data: { statusz: 'kikulve', kuldesDatum: new Date(), kovetesSzamlalo: 0, utolsoKovetesDatum: null },
  })

  return NextResponse.json({ ok: true, emailSent, smsSent })
}
