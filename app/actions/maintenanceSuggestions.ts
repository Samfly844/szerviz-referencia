'use server'

import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { KATEGORIA_LABELS } from '@/lib/felvetelKategoria'

const InputSchema = z.object({
  vehicleId: z.string().min(1).max(100),
})

export interface MaintenanceSuggestion {
  kategoria: string
  kategoriaLabel: string
  avgIntervalDays: number
  lastOccurrence: string
  predictedNext: string
  isOverdue: boolean
  confidenceScore: number
  count: number
  currentKmOra: number | null
}

export async function getMaintenanceSuggestions(
  input: unknown
): Promise<
  { ok: true; data: MaintenanceSuggestion[]; disclaimer: string } | { ok: false; error: string }
> {
  const session = await getSession()
  if (!session) return { ok: false, error: 'Nincs bejelentkezve' }

  const parsed = InputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Érvénytelen bemenet' }

  const { vehicleId } = parsed.data
  const ownerId = getWorkshopUserId(session)

  const vehicle = await prisma.auto.findFirst({
    where: { id: vehicleId, userId: ownerId },
    select: { id: true, kmOra: true },
  })
  if (!vehicle) return { ok: false, error: 'Ismeretlen jármű' }

  const records = await prisma.felvetel.findMany({
    where: {
      userId: ownerId,
      autoId: vehicleId,
      isMajorWork: true,
      kategoria: { not: null },
    },
    orderBy: { createdAt: 'asc' },
    select: { kategoria: true, createdAt: true },
  })

  const byKat = new Map<string, Date[]>()
  for (const r of records) {
    if (!r.kategoria) continue
    if (!byKat.has(r.kategoria)) byKat.set(r.kategoria, [])
    byKat.get(r.kategoria)!.push(r.createdAt)
  }

  const now = new Date()
  const sixMonthsOut = new Date(now.getTime() + 6 * 30 * 24 * 60 * 60 * 1000)
  const suggestions: MaintenanceSuggestion[] = []

  for (const [kat, dates] of byKat.entries()) {
    if (dates.length < 2) continue

    const intervals: number[] = []
    for (let i = 1; i < dates.length; i++) {
      const diffMs = dates[i].getTime() - dates[i - 1].getTime()
      intervals.push(diffMs / (1000 * 60 * 60 * 24))
    }

    const avgIntervalDays = intervals.reduce((a, b) => a + b, 0) / intervals.length
    const lastDate = dates[dates.length - 1]
    const predictedDate = new Date(lastDate.getTime() + avgIntervalDays * 24 * 60 * 60 * 1000)
    const isOverdue = predictedDate < now

    if (predictedDate > sixMonthsOut && !isOverdue) continue

    suggestions.push({
      kategoria: kat,
      kategoriaLabel: KATEGORIA_LABELS[kat] ?? kat,
      avgIntervalDays: Math.round(avgIntervalDays),
      lastOccurrence: lastDate.toISOString(),
      predictedNext: predictedDate.toISOString(),
      isOverdue,
      confidenceScore: Math.min(100, Math.round((dates.length / 5) * 100)),
      count: dates.length,
      currentKmOra: vehicle.kmOra,
    })
  }

  suggestions.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
    return new Date(a.predictedNext).getTime() - new Date(b.predictedNext).getTime()
  })

  return {
    ok: true,
    data: suggestions,
    disclaimer:
      'Az ajánlások az előzményadatok alapján számított becslések – nem helyettesítik a szakértői értékelést.',
  }
}
