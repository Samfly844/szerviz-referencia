import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { getSubscription, isFeatureEnabled } from '@/lib/plan'

const PutSchema = z.object({ enabled: z.boolean() })

/** Aktualis allapot: a kapcsolo + hogy a csomag egyaltalan engedi-e (Pro+). */
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const [user, sub] = await Promise.all([
    prisma.user.findUnique({ where: { id: ownerId }, select: { smsNotificationsEnabled: true } }),
    getSubscription(ownerId),
  ])

  return NextResponse.json({
    smsNotificationsEnabled: !!user?.smsNotificationsEnabled,
    allowed: isFeatureEnabled(sub, 'sms_communication'),
  })
}

/** Kapcsolo allitas — csak OWNER, csak Pro+ (featureGuard). */
export async function PUT(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (session.role !== 'OWNER') {
    return NextResponse.json({ error: 'Csak a tulajdonos modosithatja' }, { status: 403 })
  }
  const gate = await featureGuard(session, 'sms_communication')
  if (gate) return gate

  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Ervenytelen keres' }, { status: 400 }) }
  const parsed = PutSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Ervenytelen adat' }, { status: 400 })

  await prisma.user.update({
    where: { id: session.userId },
    data: { smsNotificationsEnabled: parsed.data.enabled },
  })

  return NextResponse.json({ ok: true, smsNotificationsEnabled: parsed.data.enabled })
}
