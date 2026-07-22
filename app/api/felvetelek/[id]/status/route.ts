import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { audit } from '@/lib/audit'
import { ALL_STATUSES, isNotifiableStatusTransition } from '@/lib/felvetelStatus'
import { z } from 'zod'
import { authorize } from '@/lib/authorize'
import { getWorkshopUserId } from '@/lib/workshop'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'
import { rateLimit } from '@/lib/rateLimit'
import { sendSms, buildFelvetelReadySms } from '@/lib/sms'
import { sendFelvetelReadyEmail } from '@/lib/email'
import { logger } from '@/lib/observability/logger'

// Munkalap státusz-léptetés. A teljes workflow (beérkezett → diagnosztika →
// alkatrészre vár → javítás → tesztkör → átvehető) + a legacy ajánlat-státuszok.
const StatusSchema = z.object({
  statusz: z.enum(ALL_STATUSES as [string, ...string[]]),
})

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('felvetel:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const ownerId = getWorkshopUserId(session)

  const { id } = await params
  const existing = await prisma.felvetel.findUnique({ where: { id, userId: ownerId } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Érvénytelen kérelem' }, { status: 400 })
  }
  const parsed = StatusSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen státusz' }, { status: 400 })

  if (parsed.data.statusz === existing.statusz) {
    return NextResponse.json(existing)
  }

  const updated = await prisma.felvetel.update({
    where: { id },
    data: { statusz: parsed.data.statusz },
  })

  await audit({
    userId: session.userId,
    workshopId: session.workshopId ?? session.userId,
    actorEmail: session.email,
    action: 'STATUS_CHANGE',
    entity: 'Felvetel',
    entityId: id,
    details: { from: existing.statusz, to: parsed.data.statusz },
    ip: req.headers.get('fly-client-ip') ?? req.headers.get('x-forwarded-for'),
    userAgent: req.headers.get('user-agent'),
  })

  // Kulcsallomas-ertesites (Enterprise, opt-out nelkul): best-effort, awaitolt,
  // az EGESZ blokk try/catch-be csomagolva — egy tranziens Resend/Twilio hiba
  // NEM buktathatja el a fo Kanban-statuszvaltast (brief 5. szakasz, Omega-pont).
  if (isNotifiableStatusTransition(existing.statusz, parsed.data.statusz)) {
    try {
      const sub = await getSubscription(ownerId)
      if (isFeatureEnabled(sub, 'felvetel_status_notification')) {
        const limit = rateLimit(`felvetel:statusnotif:${ownerId}`, 20, 5 * 60_000)
        if (!limit.ok) {
          // Soft-fail (mint a testvér-route, felvetelek/[id]/send) — a Kanban-státuszváltás
          // NEM bukhat el emiatt, de a breach eddig teljesen néma volt (se 429, se audit).
          void audit({
            userId: ownerId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: ownerId,
            details: { endpoint: '/api/felvetelek/[id]/status', scope: 'notification-soft-fail' },
          })
        }
        if (limit.ok) {
          const owner = await prisma.user.findUnique({
            where: { id: ownerId },
            select: { email: true, phone: true, name: true, company: true },
          })
          const szervizNev = owner?.company ?? owner?.name ?? undefined
          if (updated.ugyfelTelefon) {
            await sendSms({
              to: updated.ugyfelTelefon,
              message: buildFelvetelReadySms({
                ugyfelNev: updated.ugyfelNev || 'Ugyfelunk',
                rendszam: updated.rendszam,
                szervizNev: szervizNev || 'A szerviz',
              }),
            })
          }
          if (updated.ugyfelEmail) {
            await sendFelvetelReadyEmail({
              to: updated.ugyfelEmail,
              rendszam: updated.rendszam,
              ugyfelNev: updated.ugyfelNev,
              szervizNev,
              keszito: { email: owner?.email, phone: owner?.phone, name: owner?.name ?? owner?.company ?? undefined },
            })
          }
        }
      }
    } catch (e) {
      logger.error('felvetel.status_notification_failed', {
        felvetelId: id,
        toStatus: parsed.data.statusz,
        error: e instanceof Error ? e.message : 'unknown',
      })
    }
  }

  return NextResponse.json(updated)
}
