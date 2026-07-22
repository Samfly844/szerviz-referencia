'use server'

import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { KATEGORIA_LABELS } from '@/lib/felvetelKategoria'

const InputSchema = z.object({
  threshold: z.number().int().min(2).max(10).default(3),
  limit: z.number().int().min(1).max(20).default(10),
})

export interface RecurringProblem {
  autoId: string
  rendszam: string
  ugyfelNev: string | null
  kategoria: string
  kategoriaLabel: string
  count: number
  lastOccurrence: string
}

export async function getRecurringProblems(
  input: unknown
): Promise<{ ok: true; data: RecurringProblem[] } | { ok: false; error: string }> {
  const session = await getSession()
  if (!session) return { ok: false, error: 'Nincs bejelentkezve' }

  const parsed = InputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Érvénytelen bemenet' }

  const { threshold, limit } = parsed.data
  const ownerId = getWorkshopUserId(session)

  const twelveMonthsAgo = new Date()
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1)

  const groups = await prisma.felvetel.groupBy({
    by: ['autoId', 'kategoria'],
    where: {
      userId: ownerId,
      isMajorWork: true,
      kategoria: { not: null },
      autoId: { not: null },
      createdAt: { gte: twelveMonthsAgo },
    },
    _count: { id: true },
    _max: { createdAt: true },
    having: {
      id: { _count: { gte: threshold } },
    },
    orderBy: [{ _count: { id: 'desc' } }, { _max: { createdAt: 'desc' } }],
    take: limit,
  })

  if (groups.length === 0) return { ok: true, data: [] }

  const autoIds = groups.map((g) => g.autoId).filter(Boolean) as string[]
  const autok = await prisma.auto.findMany({
    where: { id: { in: autoIds }, userId: ownerId },
    select: { id: true, rendszam: true, ugyfelNev: true },
  })
  const autoMap = new Map(autok.map((a) => [a.id, a]))

  const data: RecurringProblem[] = groups
    .filter((g) => g.autoId && autoMap.has(g.autoId))
    .map((g) => {
      const auto = autoMap.get(g.autoId!)!
      return {
        autoId: auto.id,
        rendszam: auto.rendszam,
        ugyfelNev: auto.ugyfelNev,
        kategoria: g.kategoria!,
        kategoriaLabel: KATEGORIA_LABELS[g.kategoria!] ?? g.kategoria!,
        count: g._count.id,
        lastOccurrence: g._max.createdAt!.toISOString(),
      }
    })

  return { ok: true, data }
}
