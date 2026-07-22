import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAdminApi } from '@/lib/requireAdmin'

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi()
  if (guard instanceof NextResponse) return guard

  const url = new URL(req.url)
  const q = (url.searchParams.get('q') || '').slice(0, 200).trim()
  const status = url.searchParams.get('status') || 'all' // all | active | deactivated
  const page = Math.max(1, Math.min(10000, parseInt(url.searchParams.get('page') || '1', 10) || 1))
  const pageSize = 50

  const where: Record<string, unknown> = {}

  // Exact email/company prefix keresés — szándékosan korlátozott, hogy ne indítsunk
  // full table scan-t. A LIKE 'pattern%' indexelt prefix scan, nem szubsztring.
  if (q) {
    where.OR = [
      { email: { startsWith: q.toLowerCase(), mode: 'insensitive' } },
      { company: { startsWith: q, mode: 'insensitive' } },
      { name: { startsWith: q, mode: 'insensitive' } },
    ]
  }
  if (status === 'active') where.deactivatedAt = null
  if (status === 'deactivated') where.deactivatedAt = { not: null }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: pageSize,
      skip: (page - 1) * pageSize,
      select: {
        id: true,
        email: true,
        name: true,
        company: true,
        role: true,
        workshopId: true,
        createdAt: true,
        emailVerifiedAt: true,
        deactivatedAt: true,
        deactivatedBy: true,
        deactivatedReason: true,
      },
    }),
    prisma.user.count({ where }),
  ])

  return NextResponse.json({ users, total, page, pageSize })
}
