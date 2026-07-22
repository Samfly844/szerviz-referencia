import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { verifyFelvetelToken } from '@/lib/publicToken'

// POST: ügyfél ajánlat-válasza (elfogad/elutasít).
// Tudatosan POST (nem GET) — egy state-módosító GET-et az email-kliensek és
// link-scannerek prefetch-elve automatikusan kiválthatnának (auto-elfogadás).
// A mutáció így csak explicit gombnyomásra (POST) történik.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const id = typeof body?.id === 'string' ? body.id : null
  const token = typeof body?.token === 'string' ? body.token : null
  const valasz = typeof body?.valasz === 'string' ? body.valasz : null

  if (!id || !token || !valasz) {
    return NextResponse.json({ error: 'Hiányzó paraméterek' }, { status: 400 })
  }

  if (!['elfogadva', 'elutasitva'].includes(valasz)) {
    return NextResponse.json({ error: 'Érvénytelen válasz' }, { status: 400 })
  }

  const f = await prisma.felvetel.findUnique({ where: { id }, select: { userId: true, statusz: true } })
  if (!f) return NextResponse.json({ error: 'Nem található' }, { status: 404 })

  if (!verifyFelvetelToken(token, f.userId, id)) {
    return NextResponse.json({ error: 'Érvénytelen token' }, { status: 403 })
  }

  // Első válasz nyer — már megválaszolt ajánlat nem módosítható.
  if (f.statusz === 'elfogadva' || f.statusz === 'elutasitva') {
    return NextResponse.json({ ok: true, statusz: f.statusz, alreadyResponded: true })
  }

  await prisma.felvetel.update({ where: { id }, data: { statusz: valasz } })
  return NextResponse.json({ ok: true, statusz: valasz, alreadyResponded: false })
}
