import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  const auto = await prisma.auto.findUnique({
    where: { portalToken: token },
    select: {
      id: true,
      rendszam: true,
      marka: true,
      tipus: true,
      evjarat: true,
      muszakiLejarat: true,
      kmOra: true,
      ugyfelNev: true,
      user: { select: { name: true, company: true, phone: true } },
      felvetelek: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          rendszam: true,
          statusz: true,
          megjegyzes: true,
          fajlok: true,
          ajanlat: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  })

  if (!auto) return NextResponse.json({ error: 'Az oldal nem található.' }, { status: 404 })

  return NextResponse.json(auto)
}
