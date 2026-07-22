import { NextRequest, NextResponse } from 'next/server'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'

export const dynamic = 'force-dynamic'

const inProgress = new Set<string>()

function ascii(str?: string | null): string {
  if (!str) return ''
  return str
    .replace(/[áÁ]/g, c => c === 'á' ? 'a' : 'A')
    .replace(/[éÉ]/g, c => c === 'é' ? 'e' : 'E')
    .replace(/[íÍ]/g, c => c === 'í' ? 'i' : 'I')
    .replace(/[óöőÓÖŐ]/g, c => /[őöó]/.test(c) ? 'o' : 'O')
    .replace(/[úüűÚÜŰ]/g, c => /[űüú]/.test(c) ? 'u' : 'U')
}

interface Item {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
  afaKulcs: number
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const gate = await featureGuard(session, 'ajanlat')
  if (gate) return gate

  const { id } = await params
  const userId = getWorkshopUserId(session)

  if (inProgress.has(session.userId)) {
    return NextResponse.json({ error: 'Már folyamatban van PDF generálás' }, { status: 429 })
  }

  const ajanlat = await prisma.ajanlat.findFirst({ where: { id, userId } })
  if (!ajanlat) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const owner = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, company: true, email: true, phone: true },
  })

  let items: Item[] = []
  try { items = JSON.parse(ajanlat.tetelek) } catch { items = [] }

  inProgress.add(session.userId)
  try {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842])
    const { width, height } = page.getSize()
    const B = await pdf.embedFont(StandardFonts.HelveticaBold)
    const N = await pdf.embedFont(StandardFonts.Helvetica)

    const BLUE = rgb(0.23, 0.51, 0.96)
    const NAVY = rgb(0.06, 0.09, 0.16)
    const GRAY = rgb(0.5, 0.55, 0.6)
    const LIGHTGRAY = rgb(0.93, 0.94, 0.96)
    const WHITE = rgb(1, 1, 1)
    const BLACK = rgb(0.1, 0.1, 0.1)

    // Fejléc
    page.drawRectangle({ x: 0, y: height - 100, width, height: 100, color: NAVY })
    page.drawRectangle({ x: 0, y: height - 103, width, height: 3, color: BLUE })

    const ownerName = ascii(owner?.company || owner?.name || 'Szerviz')
    page.drawText(ownerName.toUpperCase().slice(0, 40), { x: 40, y: height - 45, size: 18, font: B, color: WHITE })
    page.drawText('ARAJANLAT', { x: 40, y: height - 70, size: 12, font: N, color: GRAY })

    const dateStr = new Date(ajanlat.createdAt).toLocaleDateString('hu-HU')
    page.drawText(`Datum: ${dateStr}`, { x: width - 200, y: height - 50, size: 9, font: N, color: GRAY })
    page.drawText(`Ajanlat sz.: ${ajanlat.id.slice(0, 8).toUpperCase()}`, { x: width - 200, y: height - 65, size: 9, font: N, color: GRAY })
    if (ajanlat.ervenyesIg) {
      const erv = new Date(ajanlat.ervenyesIg).toLocaleDateString('hu-HU')
      page.drawText(`Ervenyes: ${erv}`, { x: width - 200, y: height - 80, size: 9, font: N, color: GRAY })
    }

    let y = height - 130

    // Ugyfel adatok
    page.drawText('UGYFEL', { x: 40, y, size: 10, font: B, color: BLUE })
    y -= 8
    page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: LIGHTGRAY })
    y -= 18

    const lines: [string, string][] = [
      ['Nev:', ascii(ajanlat.ugyfelNev)],
      ['Email:', ajanlat.ugyfelEmail || '-'],
      ['Telefon:', ajanlat.ugyfelTelefon || '-'],
      ['Rendszam:', ascii(ajanlat.rendszam) || '-'],
    ]
    for (const [k, v] of lines) {
      page.drawText(k, { x: 40, y, size: 9, font: B, color: GRAY })
      page.drawText(v, { x: 130, y, size: 10, font: N, color: BLACK })
      y -= 16
    }

    y -= 10

    // Tetelek tablazat fejlec
    page.drawText('TETELEK', { x: 40, y, size: 10, font: B, color: BLUE })
    y -= 8
    page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: LIGHTGRAY })
    y -= 18

    page.drawRectangle({ x: 40, y: y - 6, width: width - 80, height: 20, color: LIGHTGRAY })
    page.drawText('Megnevezes', { x: 48, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    page.drawText('Menny.', { x: 320, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    page.drawText('Egyseg ar', { x: 385, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    page.drawText('Osszesen', { x: 480, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    y -= 22

    let totalNetto = 0
    for (const it of items) {
      const subtotal = it.nettoAr * it.mennyiseg
      totalNetto += subtotal
      page.drawText(ascii(it.megnevezes).slice(0, 50), { x: 48, y, size: 9, font: N, color: BLACK })
      page.drawText(`${it.mennyiseg} ${ascii(it.egyseg)}`, { x: 320, y, size: 9, font: N, color: BLACK })
      page.drawText(`${it.nettoAr.toLocaleString('hu-HU')} Ft`, { x: 385, y, size: 9, font: N, color: BLACK })
      page.drawText(`${subtotal.toLocaleString('hu-HU')} Ft`, { x: 480, y, size: 9, font: B, color: BLACK })
      y -= 17
      page.drawLine({ start: { x: 40, y: y + 4 }, end: { x: width - 40, y: y + 4 }, thickness: 0.3, color: rgb(0.93, 0.93, 0.93) })
      if (y < 200) {
        // Új oldal nem szukséges most, csak vagjuk le
        break
      }
    }

    const afaOsszeg = Math.round(totalNetto * (ajanlat.afaKulcs / 100))
    const totalBrutto = totalNetto + afaOsszeg

    y -= 10
    page.drawRectangle({ x: 320, y: y - 70, width: width - 320 - 40, height: 75, color: NAVY })
    page.drawText('Netto:', { x: 332, y: y - 12, size: 9, font: N, color: GRAY })
    page.drawText(`${totalNetto.toLocaleString('hu-HU')} Ft`, { x: 460, y: y - 12, size: 10, font: N, color: WHITE })
    page.drawText(`AFA (${ajanlat.afaKulcs}%):`, { x: 332, y: y - 30, size: 9, font: N, color: GRAY })
    page.drawText(`${afaOsszeg.toLocaleString('hu-HU')} Ft`, { x: 460, y: y - 30, size: 10, font: N, color: WHITE })
    page.drawText('BRUTTO:', { x: 332, y: y - 55, size: 11, font: B, color: WHITE })
    page.drawText(`${totalBrutto.toLocaleString('hu-HU')} Ft`, { x: 440, y: y - 55, size: 13, font: B, color: BLUE })
    y -= 90

    if (ajanlat.megjegyzes) {
      page.drawText('MEGJEGYZES', { x: 40, y, size: 10, font: B, color: BLUE })
      y -= 14
      const words = ascii(ajanlat.megjegyzes).split(' ')
      let line = ''
      for (const w of words) {
        if ((line + w).length > 90) {
          page.drawText(line.trim(), { x: 40, y, size: 9, font: N, color: BLACK })
          y -= 13
          line = w + ' '
        } else line += w + ' '
      }
      if (line.trim()) {
        page.drawText(line.trim(), { x: 40, y, size: 9, font: N, color: BLACK })
        y -= 14
      }
    }

    // Lablec
    page.drawRectangle({ x: 0, y: 0, width, height: 40, color: NAVY })
    const ownerEmail = owner?.email || ''
    const ownerPhone = owner?.phone || ''
    page.drawText(ascii(ownerName), { x: 40, y: 22, size: 9, font: B, color: WHITE })
    page.drawText(`${ownerEmail}${ownerPhone ? ' | ' + ownerPhone : ''}`, { x: 40, y: 10, size: 8, font: N, color: GRAY })
    page.drawText('Az ajanlat a fenti datumtol szamitva ervenyes.', { x: width - 240, y: 16, size: 7, font: N, color: GRAY })

    const bytes = await pdf.save()

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="arajanlat-${ajanlat.id.slice(0, 8)}.pdf"`,
      },
    })
  } finally {
    inProgress.delete(session.userId)
  }
}
