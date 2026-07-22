import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { getSubscription, canAccess } from '@/lib/plan'
import { getWorkshopUserId } from '@/lib/workshop'
import prisma from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const ownerId = getWorkshopUserId(session)
  const sub = await getSubscription(ownerId)
  if (!sub || !sub.isActive || !canAccess(sub, 'customers')) {
    return NextResponse.json({ error: 'Hozzáférés megtagadva' }, { status: 403 })
  }

  const rendszam = req.nextUrl.searchParams.get('rendszam')
  if (!rendszam) return NextResponse.json({ error: 'rendszam kötelező' }, { status: 400 })
  if (rendszam.length > 20) return NextResponse.json({ error: 'rendszam túl hosszú' }, { status: 400 })

  const userId = getWorkshopUserId(session)
  const felvetelek = await prisma.felvetel.findMany({
    where: { userId, rendszam: rendszam.toUpperCase() },
    orderBy: { createdAt: 'desc' },
    // A modal a legutóbbi munkákat mutatja — felső korlát a válaszméretre (IN-04).
    take: 100,
    select: {
      id: true,
      createdAt: true,
      statusz: true,
      isMajorWork: true,
      ajanlat: true,
      megjegyzes: true,
      tipus: true,
    },
  })

  return NextResponse.json(felvetelek)
}
