import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getDayAvailability } from '@/lib/booking'

export const dynamic = 'force-dynamic'

// Publikus: szabad időslotok egy adott napra, a foglaló token alapján.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const dateStr = req.nextUrl.searchParams.get('date')
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json({ error: 'Érvénytelen dátum' }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { bookingToken: token }, select: { id: true } })
  if (!user) return NextResponse.json({ error: 'Ismeretlen foglaló oldal' }, { status: 404 })

  const av = await getDayAvailability(user.id, dateStr)
  // Csak a szabad sávokat adjuk vissza — nincs ügyféladat
  return NextResponse.json({ open: av.open, slotPerc: av.slotPerc, freeSlots: av.freeSlots })
}
