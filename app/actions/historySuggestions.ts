'use server'

import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'

const InputSchema = z.object({
  rendszam: z.string().min(2).max(20),
  kategoria: z.string().min(1).max(50),
})

export interface SuggestedPart {
  alkatreszId: string
  nev: string
  cikkszam: string | null
  egyseg: string
  mennyiseg: number
  egysegarar: number
}

export interface HistorySuggestion {
  felvetelId: string
  createdAt: string
  parts: SuggestedPart[]
  laborPercEstimate: number | null
  megjegyzes: string | null
}

export async function getHistorySuggestions(
  input: unknown
): Promise<{ ok: true; data: HistorySuggestion[] } | { ok: false; error: string }> {
  const session = await getSession()
  if (!session) return { ok: false, error: 'Nincs bejelentkezve' }

  const parsed = InputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Érvénytelen bemenet' }

  const { rendszam, kategoria } = parsed.data
  const ownerId = getWorkshopUserId(session)

  const historicalRecords = await prisma.felvetel.findMany({
    where: {
      userId: ownerId,
      rendszam: rendszam.toUpperCase(),
      kategoria,
      isMajorWork: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      createdAt: true,
      megjegyzes: true,
      alkatreszek: {
        select: {
          alkatreszId: true,
          mennyiseg: true,
          egysegarar: true,
          alkatresz: {
            select: { nev: true, cikkszam: true, egyseg: true },
          },
        },
      },
    },
  })

  if (historicalRecords.length === 0) return { ok: true, data: [] }

  const felvetelIds = historicalRecords.map((r) => r.id)
  const linkedAppts = await prisma.appointment.findMany({
    where: { userId: ownerId, felvetelId: { in: felvetelIds } },
    select: { felvetelId: true, idotartamPerc: true },
  })
  const apptByFelvetel = new Map(
    linkedAppts.filter((a) => a.felvetelId).map((a) => [a.felvetelId!, a.idotartamPerc])
  )

  const data: HistorySuggestion[] = historicalRecords.map((r) => ({
    felvetelId: r.id,
    createdAt: r.createdAt.toISOString(),
    megjegyzes: r.megjegyzes,
    parts: r.alkatreszek.map((a) => ({
      alkatreszId: a.alkatreszId,
      nev: a.alkatresz.nev,
      cikkszam: a.alkatresz.cikkszam,
      egyseg: a.alkatresz.egyseg,
      mennyiseg: a.mennyiseg,
      egysegarar: Number(a.egysegarar),
    })),
    laborPercEstimate: apptByFelvetel.get(r.id) ?? null,
  }))

  return { ok: true, data }
}
