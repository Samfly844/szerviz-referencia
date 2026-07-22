import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'

export const dynamic = 'force-dynamic'

const PatchSchema = z.object({
  status: z.enum(['reviewed', 'dismissed', 'false_positive']),
  reviewNote: z.string().max(1000).optional(),
})

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  const alert = await prisma.fraudAlert.findUnique({ where: { id } })
  if (!alert) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const [user, recentOrders, baseline] = await Promise.all([
    prisma.user.findUnique({
      where: { id: alert.userId },
      select: { email: true, company: true, createdAt: true, role: true },
    }),
    prisma.simplePayOrder.findMany({
      where: { userId: alert.userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { orderRef: true, amount: true, status: true, createdAt: true, plan: true },
    }),
    prisma.transactionBaseline.findUnique({ where: { userId: alert.userId } }),
  ])

  return NextResponse.json({ alert, user, recentOrders, baseline })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const { id } = await params
  const existing = await prisma.fraudAlert.findUnique({ where: { id }, select: { id: true } })
  if (!existing) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const body = await req.json().catch(() => null)
  const parsed = PatchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Érvénytelen adatok' }, { status: 400 })

  const alert = await prisma.fraudAlert.update({
    where: { id },
    data: {
      status: parsed.data.status,
      reviewedBy: guard.email,
      reviewedAt: new Date(),
      reviewNote: parsed.data.reviewNote ?? null,
    },
  })

  return NextResponse.json({ alert })
}
