import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/**
 * Anonimizált megjelenítő-név testimonialokhoz: vezetéknév + keresztnév-kezdőbetű
 * (magyar "Vezetéknév Keresztnév" sorrend), pl. "Kovács J.". Sosem ad vissza
 * teljes e-mailt vagy teljes nevet — ez egy AUTH NÉLKÜLI publikus végpont.
 */
function anonimizalNev(nev: string | null): string {
  if (!nev) return 'Vendég ügyfél'
  const parts = nev.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Vendég ügyfél'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const limit = Math.min(parseInt(searchParams.get('limit') ?? '20'), 100)

  const felvetelek = await prisma.felvetel.findMany({
    where: {
      ertekeles: { not: null },
    },
    // FIGYELEM: ugyfelEmail SZÁNDÉKOSAN nincs a select-ben — ez a végpont auth és
    // tenant-szűrés nélkül publikus, így nem szivárogtathat ügyfél-PII-t (GDPR).
    select: { id: true, ugyfelNev: true, ertekeles: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
    take: limit,
  })

  const reviews = felvetelek
    .map(f => {
      try {
        const e = JSON.parse(f.ertekeles!) as { csillag?: number; szoveg?: string }
        if (!e.csillag || e.csillag < 1) return null
        return {
          id: f.id,
          nev: anonimizalNev(f.ugyfelNev),
          szoveg: e.szoveg || 'Nincs szöveges értékelés.',
          ertekeles: e.csillag,
          datum: f.updatedAt,
        }
      } catch {
        return null
      }
    })
    .filter(Boolean)

  return NextResponse.json(reviews)
}
