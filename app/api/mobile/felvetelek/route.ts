import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { resolveMobileUser } from '@/lib/accessControl'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) {
    return NextResponse.json({ hiba: auth.error }, { status: auth.status })
  }
  // Workshop-szintű lista: a műhely minden felvétele (nem csak a feltöltőé).
  const ownerId = auth.ownerId

  const lista = await prisma.felvetel.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(lista)
}
