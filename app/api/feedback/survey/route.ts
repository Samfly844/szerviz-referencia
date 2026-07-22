import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/observability/logger'

const Schema = z.object({
  type: z.enum(['trial_no_upgrade', 'downgrade', 'cancel', 'general']),
  reason: z.enum(['too_expensive', 'missing_feature', 'just_testing', 'competitor', 'not_ready', 'other']).optional(),
  freeText: z.string().max(1000).optional(),
})

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const { type, reason, freeText } = parsed.data

  // Ugyanolyan típusú feedback ma már beküldve → idempotens, ne duplikáljuk
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const existing = await prisma.feedback.findFirst({
    where: { userId: session.userId, type, createdAt: { gte: today } },
  })
  if (existing) {
    return NextResponse.json({ ok: true, duplicate: true })
  }

  await prisma.feedback.create({
    data: { userId: session.userId, type, reason, freeText },
  })

  logger.info('feedback.survey.submitted', { userId: session.userId, type, reason })

  return NextResponse.json({ ok: true })
}
