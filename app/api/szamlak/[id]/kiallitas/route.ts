import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/session'
import { getWorkshopUserId, canManageBilling } from '@/lib/workshop'
import { featureGuard } from '@/lib/featureGuard'
import { authorize } from '@/lib/authorize'
import { kiallitSzamla, type SzamlazzTetel } from '@/lib/szamlazz'
import { decryptSecretOrLegacy, encryptSecret, needsRotation } from '@/lib/secretBox'
import { createBillingoSzamla, isBillingoConfigured } from '@/lib/billingo'
import { logger } from '@/lib/observability/logger'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorize('invoice:write')
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const session = auth.session
  const gate = await featureGuard(session, 'szamlak')
  if (gate) return gate
  if (!canManageBilling(session)) return NextResponse.json({ error: 'Nincs jogosultság' }, { status: 403 })

  const { id } = await params
  const userId = getWorkshopUserId(session)

  const [szamla, user] = await Promise.all([
    prisma.szamla.findFirst({ where: { id, userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { szamlazzApiKey: true } }),
  ])

  if (!szamla) return NextResponse.json({ error: 'Nem található' }, { status: 404 })
  if (szamla.statusz !== 'DRAFT') return NextResponse.json({ error: 'Csak DRAFT státuszú számla állítható ki' }, { status: 400 })

  // Provider kiválasztása: Billingo (env) > Számlázz.hu (user API key)
  const useBillingo = isBillingoConfigured()
  const szamlazzApiKey = decryptSecretOrLegacy(user?.szamlazzApiKey)
  // Lazy rotáció: a legacy plaintext (vagy régi kulcsú) tárolt kulcs átírása titkosítottra.
  if (szamlazzApiKey && needsRotation(user?.szamlazzApiKey)) {
    await prisma.user.update({ where: { id: userId }, data: { szamlazzApiKey: encryptSecret(szamlazzApiKey) } })
      .catch(() => { /* best-effort — a számlakiállítást nem blokkolja */ })
  }
  if (!useBillingo && !szamlazzApiKey) {
    return NextResponse.json({
      error: 'Nincs számlázó provider konfigurálva. Állítsa be a Számlázz.hu API kulcsot a Beállításokban, vagy a BILLINGO_API_KEY env változót.',
    }, { status: 400 })
  }

  let tetelek: SzamlazzTetel[]
  try {
    tetelek = (JSON.parse(szamla.tetelek) as Array<{
      megnevezes: string; mennyiseg: number; egyseg: string; nettoAr: number; afaKulcs: number
    }>).map(t => ({
      megnevezes: t.megnevezes,
      mennyiseg: t.mennyiseg,
      egyseg: t.egyseg,
      nettoEgysegAr: t.nettoAr,
      afaKulcs: t.afaKulcs,
    }))
  } catch {
    return NextResponse.json({ error: 'Hibás tételek' }, { status: 400 })
  }

  const szamlaAdatok = {
    ugyfelNev: szamla.ugyfelNev,
    ugyfelCim: szamla.ugyfelCim ?? '',
    ugyfelAdoszam: szamla.ugyfelAdoszam ?? undefined,
    ugyfelEmail: szamla.ugyfelEmail ?? undefined,
    tetelek,
    megjegyzes: szamla.megjegyzes ?? undefined,
    fizetesiHatarido: szamla.fizetesiHatarido ?? undefined,
  }

  try {
    const result = useBillingo
      ? await createBillingoSzamla({ ...szamlaAdatok, apiKey: process.env.BILLINGO_API_KEY! })
      : await kiallitSzamla({ ...szamlaAdatok, apiKey: szamlazzApiKey! })

    const updated = await prisma.szamla.update({
      where: { id },
      data: {
        statusz: 'KIALLITVA',
        szamlaszam: result.szamlaszam,
        bruttoOsszeg: result.brutto,
        // Billingo-nál a PDF újra-letöltéséhez a belső document ID kell (nem a szamlaszam) —
        // ezt tároljuk el, hogy a /pdf route később vissza tudja kérni.
        ...(useBillingo && 'billingoId' in result && result.billingoId
          ? { externalId: String(result.billingoId) }
          : {}),
      },
    })

    return NextResponse.json({ ...updated, pdfUrl: result.pdfUrl })
  } catch (err: unknown) {
    // A Számlázz.hu hibaüzenet tartalmazhat belső adat (partner, adóigazolás) szivárogtatást.
    // Kifelé csak generikus üzenet; a részletet structured log-ban tartjuk.
    logger.error('szamla.kiallitas.error', {
      userId,
      szamlaId: id,
      error: err instanceof Error ? err.message : 'unknown',
    })
    return NextResponse.json({ error: 'Számlakiállítás sikertelen — próbálja újra később vagy lépjen kapcsolatba az ügyfélszolgálattal.' }, { status: 502 })
  }
}
