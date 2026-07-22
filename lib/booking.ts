import prisma from '@/lib/prisma'

export function generateSlots(kezdes: string, vege: string, slotPerc: number): string[] {
  const [sh, sm] = kezdes.split(':').map(Number)
  const [eh, em] = vege.split(':').map(Number)
  const start = sh * 60 + sm
  const end = eh * 60 + em
  const out: string[] = []
  for (let m = start; m + slotPerc <= end; m += slotPerc) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  return out
}

export interface DayAvailability {
  open: boolean
  slotPerc: number
  freeSlots: string[]
  // slot -> egy szabad emelő id-ja (vagy null, ha nincs emelő beállítva)
  freeLiftBySlot: Record<string, string | null>
  capacity: number
}

/**
 * Egy adott napra kiszámolja a szabad időslotokat — csak a szabad sávokat adja
 * vissza (nem szivárog ügyféladat). Kapacitás = aktív emelők száma (min. 1).
 */
export async function getDayAvailability(userId: string, dateStr: string): Promise<DayAvailability> {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dayIndex = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7

  const [wh, lifts, booked] = await Promise.all([
    prisma.workingHours.findUnique({ where: { userId_nap: { userId, nap: dayIndex } } }),
    prisma.lift.findMany({
      where: { userId, aktiv: true },
      orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    }),
    prisma.appointment.findMany({
      where: {
        userId,
        datum: { gte: new Date(`${dateStr}T00:00:00.000Z`), lte: new Date(`${dateStr}T23:59:59.999Z`) },
        statusz: { not: 'lemondott' },
      },
      select: { datum: true, liftId: true, idotartamPerc: true },
    }),
  ])

  if (!wh || !wh.aktiv) {
    return { open: false, slotPerc: wh?.slotPerc ?? 60, freeSlots: [], freeLiftBySlot: {}, capacity: 0 }
  }

  const slots = generateSlots(wh.kezdes, wh.vege, wh.slotPerc)
  const capacity = Math.max(lifts.length, 1)

  // Egy foglalás a teljes időtartamára lefoglalja a slotokat (nem csak a kezdetet)
  const countBySlot: Record<string, number> = {}
  const busyBySlot: Record<string, Set<string>> = {}
  for (const a of booked) {
    const startSlot = a.datum.toISOString().slice(11, 16)
    const startIdx = slots.indexOf(startSlot)
    if (startIdx < 0) continue
    const span = Math.max(1, Math.ceil((a.idotartamPerc || wh.slotPerc) / wh.slotPerc))
    for (let k = 0; k < span; k++) {
      const s = slots[startIdx + k]
      if (!s) break
      countBySlot[s] = (countBySlot[s] || 0) + 1
      if (a.liftId) (busyBySlot[s] ||= new Set()).add(a.liftId)
    }
  }

  const freeSlots: string[] = []
  const freeLiftBySlot: Record<string, string | null> = {}
  for (const s of slots) {
    if ((countBySlot[s] || 0) >= capacity) continue
    freeSlots.push(s)
    if (lifts.length) {
      const busy = busyBySlot[s] || new Set<string>()
      const free = lifts.find(l => !busy.has(l.id))
      freeLiftBySlot[s] = free ? free.id : null
    } else {
      freeLiftBySlot[s] = null
    }
  }

  return { open: true, slotPerc: wh.slotPerc, freeSlots, freeLiftBySlot, capacity }
}
