import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'

function generateSlots(kezdes: string, vege: string, slotPerc: number): string[] {
  const [startH, startM] = kezdes.split(':').map(Number)
  const [endH, endM] = vege.split(':').map(Number)
  const start = startH * 60 + startM
  const end = endH * 60 + endM
  const slots: string[] = []
  for (let m = start; m + slotPerc <= end; m += slotPerc) {
    slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  return slots
}

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'appointments')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const dateStr = req.nextUrl.searchParams.get('date')
  const excludeId = req.nextUrl.searchParams.get('excludeId')

  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json({ error: 'Érvénytelen dátum' }, { status: 400 })
  }

  const [year, monthNum, day] = dateStr.split('-').map(Number)
  const jsDay = new Date(Date.UTC(year, monthNum - 1, day)).getUTCDay()
  const dayIndex = (jsDay + 6) % 7

  const [wh, lifts] = await Promise.all([
    prisma.workingHours.findUnique({
      where: { userId_nap: { userId: ownerId, nap: dayIndex } },
    }),
    prisma.lift.findMany({
      where: { userId: ownerId, aktiv: true },
      orderBy: [{ sorrend: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, nev: true },
    }),
  ])

  if (!wh || !wh.aktiv) {
    return NextResponse.json({ slots: [], noWorkingHours: true, lifts, grid: {} })
  }

  const allSlots = generateSlots(wh.kezdes, wh.vege, wh.slotPerc)

  const booked = await prisma.appointment.findMany({
    where: {
      userId: ownerId,
      datum: {
        gte: new Date(`${dateStr}T00:00:00.000Z`),
        lte: new Date(`${dateStr}T23:59:59.999Z`),
      },
      statusz: { not: 'lemondott' },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, datum: true, liftId: true, ugyfelNev: true, rendszam: true, idotartamPerc: true },
  })

  // continuation = a foglalás nem ezen a sloton kezdődik, csak átnyúlik ide
  type ApptInfo = { id: string; ugyfelNev: string; rendszam: string | null; continuation: boolean; idotartamPerc: number }
  // grid[slot][liftId] = ApptInfo[] — több foglalás is férhet egy cellába (overlap engedélyezve)
  const grid: Record<string, Record<string, ApptInfo[]>> = {}
  for (const slot of allSlots) {
    grid[slot] = {}
    for (const lift of lifts) {
      grid[slot][lift.id] = []
    }
  }

  // Guard: ha a foglalás liftId-je nem szerepel az aktív liftek közt (pl. közben
  // inaktívvá tett lift), a grid[slot][liftId] undefined lenne → TypeError (500).
  const liftIds = new Set(lifts.map(l => l.id))
  const [whH, whM] = wh.kezdes.split(':').map(Number)
  const whStartMin = whH * 60 + whM
  for (const appt of booked) {
    if (!appt.liftId || !liftIds.has(appt.liftId)) continue
    // Tartomány-alapú slot-hozzárendelés: a nem slot-határra eső kezdés (pl. 08:15
    // a 60 perces rácson — a foglaló modal 5 perces / ±15p kezdést enged) a
    // legközelebbi korábbi slothoz kerül; a span a tényleges időből számolódik (WR-02).
    const startMin = appt.datum.getUTCHours() * 60 + appt.datum.getUTCMinutes()
    const startIdx = Math.floor((startMin - whStartMin) / wh.slotPerc)
    if (startIdx < 0 || startIdx >= allSlots.length) continue
    const dur = appt.idotartamPerc || wh.slotPerc
    const slotStartMin = whStartMin + startIdx * wh.slotPerc
    const span = Math.max(1, Math.ceil((startMin + dur - slotStartMin) / wh.slotPerc))
    for (let k = 0; k < span; k++) {
      const slot = allSlots[startIdx + k]
      if (!slot || !grid[slot]) break
      grid[slot][appt.liftId].push({
        id: appt.id, ugyfelNev: appt.ugyfelNev, rendszam: appt.rendszam,
        continuation: k > 0,
        idotartamPerc: appt.idotartamPerc || wh.slotPerc,
      })
    }
  }

  return NextResponse.json({
    slots: allSlots,
    slotPerc: wh.slotPerc,
    noWorkingHours: false,
    lifts,
    grid,
  })
}
