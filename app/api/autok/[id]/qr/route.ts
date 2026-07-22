import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import QRCode from 'qrcode'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const { id } = await params
  const workshopUserId = getWorkshopUserId(session)

  const auto = await prisma.auto.findFirst({
    where: { id, userId: workshopUserId },
    select: { qrToken: true, rendszam: true, portalToken: true },
  })
  if (!auto) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const portalUrl = `${appUrl}/portal/${auto.portalToken}`

  const qrDataUrl = await QRCode.toDataURL(portalUrl, {
    errorCorrectionLevel: 'M',
    margin: 2,
    color: { dark: '#1e293b', light: '#ffffff' },
    width: 300,
  })

  return NextResponse.json({
    qrDataUrl,
    portalUrl,
    rendszam: auto.rendszam,
    qrToken: auto.qrToken,
  })
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Nincs bejelentkezve' }, { status: 401 })

  const { id } = await params
  const workshopUserId = getWorkshopUserId(session)

  const auto = await prisma.auto.findFirst({ where: { id, userId: workshopUserId } })
  if (!auto) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  const updated = await prisma.auto.update({
    where: { id },
    data: { qrToken: crypto.randomUUID(), portalToken: crypto.randomUUID() },
    select: { qrToken: true, portalToken: true },
  })

  return NextResponse.json({ message: 'QR kód megújítva', ...updated })
}
