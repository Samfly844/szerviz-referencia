import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'
import { sendUpsellEmail, type UpsellStage } from '@/lib/email'

export const dynamic = 'force-dynamic'

const TEMPLATE_TO_STAGE: Record<string, UpsellStage> = { day7: 7, day14: 14, day21: 21 }

/**
 * Upsell email manuális kiküldése — CSAK admin, teszteléshez.
 *
 *   POST /api/email/upsell
 *   Body: { userId: string, emailTemplate: 'day7' | 'day14' | 'day21' }
 *
 * Nem módosítja a `upsellStage` dedup-mezőt, így a cron-sorozat nem sérül.
 */
export async function POST(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const body = await req.json().catch(() => ({}))
  const userId = typeof body.userId === 'string' ? body.userId : ''
  const stage = TEMPLATE_TO_STAGE[body.emailTemplate]

  if (!userId || !stage) {
    return NextResponse.json(
      { error: "userId és emailTemplate ('day7' | 'day14' | 'day21') kötelező" },
      { status: 400 },
    )
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  })
  if (!user) return NextResponse.json({ error: 'Felhasználó nem található' }, { status: 404 })

  try {
    await sendUpsellEmail(user.email, user.name, stage)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Email küldési hiba' }, { status: 502 })
  }

  return NextResponse.json({ ok: true, to: user.email, stage })
}
