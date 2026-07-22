import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { resolveMobileUser } from '@/lib/accessControl'
import { mobileCors } from '@/lib/mobileCors'

export const dynamic = 'force-dynamic'

export async function OPTIONS(req: NextRequest) {
  return mobileCors(new NextResponse(null, { status: 204 }), req.headers.get('origin'), 'GET, OPTIONS')
}

export async function GET(req: NextRequest) {
  const mobilCors = (res: NextResponse) => mobileCors(res, req.headers.get('origin'), 'GET, OPTIONS')

  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) {
    return mobilCors(NextResponse.json({ hiba: auth.error }, { status: auth.status }))
  }
  // Az autók a workshop-tulajdonos scope-jában vannak (a munkatárs is azt éri el)
  const userId = auth.ownerId

  const search = req.nextUrl.searchParams.get('q')?.trim()

  const autok = await prisma.auto.findMany({
    where: {
      userId,
      ...(search
        ? {
            OR: [
              { rendszam: { contains: search, mode: 'insensitive' } },
              { alvazsszam: { contains: search, mode: 'insensitive' } },
              { ugyfelNev: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: {
      id: true,
      rendszam: true,
      marka: true,
      tipus: true,
      evjarat: true,
      alvazsszam: true,
      muszakiLejarat: true,
      ugyfelNev: true,
      ugyfelEmail: true,
      ugyfelTelefon: true,
    },
  })

  return mobilCors(NextResponse.json({ autok }))
}
