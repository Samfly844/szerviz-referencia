import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'

export const dynamic = 'force-dynamic'

const QuerySchema = z.object({
  status: z.enum(['open', 'reviewed', 'dismissed', 'false_positive']).optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
  alertType: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const params = Object.fromEntries(req.nextUrl.searchParams)
  const parsed = QuerySchema.safeParse(params)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen paraméterek' }, { status: 400 })

  const { status, severity, alertType, page, limit } = parsed.data
  const skip = (page - 1) * limit

  const where = {
    ...(status ? { status } : {}),
    ...(severity ? { severity } : {}),
    ...(alertType ? { alertType } : {}),
  }

  const [alerts, total] = await Promise.all([
    prisma.fraudAlert.findMany({
      where,
      orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.fraudAlert.count({ where }),
  ])

  return NextResponse.json({ alerts, total, page, limit, pages: Math.ceil(total / limit) })
}
