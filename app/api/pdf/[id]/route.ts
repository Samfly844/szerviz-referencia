import { NextRequest, NextResponse } from 'next/server'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId } from '@/lib/workshop'

export const dynamic = 'force-dynamic'

// Felhasználónkénti párhuzamos PDF generálás limitálása — memóriavédelem
const pdfInProgress = new Set<string>()

function ascii(str?: string | null): string {
  if (!str) return ''
  return str
    .replace(/[áÁ]/g, c => c === 'á' ? 'a' : 'A')
    .replace(/[éÉ]/g, c => c === 'é' ? 'e' : 'E')
    .replace(/[íÍ]/g, c => c === 'í' ? 'i' : 'I')
    .replace(/[óöőÓÖŐ]/g, c => c === c.toLowerCase() ? 'o' : 'O')
    .replace(/[úüűÚÜŰ]/g, c => c === c.toLowerCase() ? 'u' : 'U')
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ hiba: 'Nincs bejelentkezve' }, { status: 401 })

  const { id } = await params
  const ownerId = getWorkshopUserId(session)

  if (pdfInProgress.has(session.userId)) {
    return NextResponse.json({ hiba: 'PDF generálás már folyamatban van, kérjük várjon' }, { status: 429 })
  }

  const f = await prisma.felvetel.findFirst({
    where: { id, userId: ownerId },
  })
  if (!f) return NextResponse.json({ hiba: 'Nem található' }, { status: 404 })

  const seruelesek: Array<{ leiras?: string; helyszin?: string; ar?: string; sulyossag?: string }> =
    f.seruelesek ? JSON.parse(f.seruelesek) : []

  pdfInProgress.add(session.userId)
  const pdfDoc = await PDFDocument.create()
  const oldal = pdfDoc.addPage([595, 842])
  const { width, height } = oldal.getSize()
  const B = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const N = await pdfDoc.embedFont(StandardFonts.Helvetica)

  const PIROS = rgb(0.91, 0.27, 0.38)
  const SOTET = rgb(0.1, 0.1, 0.18)
  const FEHER = rgb(1, 1, 1)
  const SZURKE = rgb(0.6, 0.6, 0.6)

  let y = height

  // Fejléc
  oldal.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: SOTET })
  oldal.drawRectangle({ x: 0, y: height - 93, width, height: 3, color: PIROS })
  oldal.drawText('SZERVIZ VIDEOCHECK', { x: 40, y: height - 45, size: 22, font: B, color: FEHER })
  oldal.drawText('v2.0 | Javitasi ajanlat', { x: 40, y: height - 68, size: 11, font: N, color: SZURKE })
  oldal.drawText(new Date().toLocaleDateString('hu-HU'), { x: width - 130, y: height - 55, size: 10, font: N, color: SZURKE })

  y = height - 115

  // Ügyfél adatok
  oldal.drawText('JARMU ES UGYFEL', { x: 40, y, size: 10, font: B, color: PIROS })
  y -= 8
  oldal.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) })
  y -= 18

  const sorok: [string, string][] = [
    ['Rendszam:', ascii(f.rendszam)],
    ['Alvazsszam:', ascii(f.alvazsszam) || '-'],
    ['Ugyfel neve:', ascii(f.ugyfelNev) || '-'],
    ['Email:', f.ugyfelEmail || '-'],
    ['Keszito:', ascii(f.keszito) || '-'],
  ]

  for (const [c, e] of sorok) {
    oldal.drawText(c, { x: 40, y, size: 10, font: B, color: rgb(0.4, 0.4, 0.4) })
    oldal.drawText(e, { x: 170, y, size: 10, font: N, color: rgb(0.1, 0.1, 0.1) })
    y -= 17
  }

  y -= 15

  // Sérülések
  oldal.drawText('SERULESEK / HIBAK', { x: 40, y, size: 10, font: B, color: PIROS })
  y -= 8
  oldal.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) })
  y -= 18

  if (!seruelesek.length) {
    oldal.drawText('Nincs rogzitett serules.', { x: 40, y, size: 10, font: N, color: SZURKE })
    y -= 20
  } else {
    oldal.drawRectangle({ x: 40, y: y - 6, width: width - 80, height: 20, color: rgb(0.95, 0.95, 0.97) })
    oldal.drawText('Leiras', { x: 48, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    oldal.drawText('Helyszin', { x: 230, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    oldal.drawText('Sulyossag', { x: 360, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    oldal.drawText('Ar (Ft)', { x: 470, y, size: 9, font: B, color: rgb(0.3, 0.3, 0.3) })
    y -= 22

    let osszesen = 0
    for (const s of seruelesek) {
      const ar = parseFloat(s.ar ?? '0') || 0
      osszesen += ar
      const sc = s.sulyossag === 'magas' ? rgb(0.8, 0.1, 0.1) : s.sulyossag === 'kozepes' ? rgb(0.8, 0.5, 0) : rgb(0.2, 0.6, 0.2)
      oldal.drawText(ascii(s.leiras) || '-', { x: 48, y, size: 9, font: N, color: rgb(0.1, 0.1, 0.1) })
      oldal.drawText(ascii(s.helyszin) || '-', { x: 230, y, size: 9, font: N, color: rgb(0.1, 0.1, 0.1) })
      oldal.drawText(s.sulyossag === 'magas' ? 'Magas' : s.sulyossag === 'kozepes' ? 'Kozepes' : 'Alacsony', { x: 360, y, size: 9, font: B, color: sc })
      oldal.drawText(ar > 0 ? ar.toLocaleString('hu-HU') : '-', { x: 470, y, size: 9, font: N, color: rgb(0.1, 0.1, 0.1) })
      y -= 17
      oldal.drawLine({ start: { x: 40, y: y + 4 }, end: { x: width - 40, y: y + 4 }, thickness: 0.3, color: rgb(0.92, 0.92, 0.92) })
    }

    y -= 5
    oldal.drawRectangle({ x: 40, y: y - 6, width: width - 80, height: 22, color: SOTET })
    oldal.drawText('BECSULT OSSZESEN:', { x: 48, y: y + 3, size: 10, font: B, color: FEHER })
    oldal.drawText(`${osszesen.toLocaleString('hu-HU')} Ft`, { x: 460, y: y + 3, size: 11, font: B, color: PIROS })
    y -= 30
  }

  y -= 10

  if (f.megjegyzes) {
    oldal.drawText('MEGJEGYZES', { x: 40, y, size: 10, font: B, color: PIROS })
    y -= 8
    oldal.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) })
    y -= 15
    const szavak = ascii(f.megjegyzes).split(' ')
    let sor = ''
    for (const szo of szavak) {
      if ((sor + szo).length > 85) {
        oldal.drawText(sor.trim(), { x: 40, y, size: 10, font: N, color: rgb(0.2, 0.2, 0.2) })
        y -= 14; sor = szo + ' '
      } else sor += szo + ' '
    }
    if (sor.trim()) { oldal.drawText(sor.trim(), { x: 40, y, size: 10, font: N, color: rgb(0.2, 0.2, 0.2) }); y -= 14 }
    y -= 10
  }

  oldal.drawRectangle({ x: 40, y: y - 42, width: width - 80, height: 52, color: rgb(1, 0.97, 0.88) })
  oldal.drawRectangle({ x: 40, y: y - 42, width: 4, height: 52, color: rgb(0.95, 0.65, 0) })
  oldal.drawText('FONTOS TAJEKOZTATAS:', { x: 52, y: y - 5, size: 9, font: B, color: rgb(0.6, 0.4, 0) })
  oldal.drawText('A fenti arak tajekoztato jelleguek, elozetes kalkulacion alapulnak.', { x: 52, y: y - 18, size: 8, font: N, color: rgb(0.4, 0.3, 0) })
  oldal.drawText('A vegleges javitasi osszeget a munka elvegzeset koveto szamlan kapja meg.', { x: 52, y: y - 30, size: 8, font: N, color: rgb(0.4, 0.3, 0) })

  oldal.drawRectangle({ x: 0, y: 0, width, height: 35, color: SOTET })
  oldal.drawText('Szerviz VideoCheck v2.0 | Az ajanlat ervenyes 30 napig.', { x: 40, y: 12, size: 8, font: N, color: SZURKE })

  const pdfBytes = await pdfDoc.save()
  pdfInProgress.delete(session.userId)

  return new NextResponse(Buffer.from(pdfBytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="ajanlat-${ascii(f.rendszam)}.pdf"`,
    },
  })
}
