import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { getSzamlazzPdf } from '@/lib/szamlazz'
import { getBillingoPdf, isBillingoConfigured } from '@/lib/billingo'
import { logger } from '@/lib/observability/logger'

// Már kiállított számla PDF-jének élő újra-lekérése a providertől (Számlázz.hu / Billingo).
// Nem perzisztáljuk magát a fájlt — a provider a forrás, ő a NAV felé jelentő fél is.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const [szamla, user] = await Promise.all([
    prisma.szamla.findFirst({ where: { id, userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { szamlazzApiKey: true } }),
  ])

  if (!szamla) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  if (szamla.statusz !== 'KIALLITVA' || !szamla.szamlaszam) {
    return NextResponse.json({ error: 'A számla még nincs kiállítva' }, { status: 400 })
  }

  const useBillingo = isBillingoConfigured() && !!szamla.externalId

  try {
    const pdf = useBillingo
      ? await getBillingoPdf(szamla.externalId!)
      : await getSzamlazzPdf(szamla.szamlaszam, user?.szamlazzApiKey || '')

    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${szamla.szamlaszam}.pdf"`,
      },
    })
  } catch (err: unknown) {
    logger.error('szamla.pdf.error', {
      userId,
      szamlaId: id,
      error: err instanceof Error ? err.message : 'unknown',
    })
    return NextResponse.json({ error: 'A számla PDF-je jelenleg nem elérhető — próbálja újra később.' }, { status: 502 })
  }
}
