import { NextRequest, NextResponse } from 'next/server'
import { HeadObjectCommand } from '@aws-sdk/client-s3'
import prisma from '@/lib/prisma'
import { getSubscription, canExceed, getPlanLimits } from '@/lib/plan'
import { getWorkshopUsage } from '@/lib/usage'
import { resolveMobileUser } from '@/lib/accessControl'
import { creatorStamp } from '@/lib/attribution'
import { rateLimit, getClientIp } from '@/lib/rateLimit'
import { mobileCors } from '@/lib/mobileCors'
import { r2, R2_BUCKET } from '@/lib/r2'
import { audit } from '@/lib/audit'

interface IncomingFajl {
  url?: string
  public_id?: string
  tipus?: string
  size?: number
}

// Csak a saját userId-prefix-szel ellátott key-eket fogadjuk el → cross-tenant link-elés ellen.
// A `public_id` user-controlled, így explicit validálni kell minden create előtt.
function isOwnKey(publicId: string | undefined, userId: string): boolean {
  if (!publicId || typeof publicId !== 'string') return false
  if (publicId.includes('..') || publicId.includes('\\')) return false
  return publicId.startsWith(`uploads/${userId}/`)
}

// Visszaadja az R2 objektum tényleges méretét — a kliens által hazudott `size`-t felülírjuk.
async function getActualSize(key: string): Promise<number> {
  try {
    const res = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }))
    return Number(res.ContentLength ?? 0)
  } catch {
    return 0
  }
}

export const dynamic = 'force-dynamic'

export async function OPTIONS(req: NextRequest) {
  return mobileCors(new NextResponse(null, { status: 204 }), req.headers.get('origin'), 'POST, OPTIONS')
}

export async function POST(req: NextRequest) {
  const mobilCors = (res: NextResponse) => mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')

  const auth = await resolveMobileUser(req.headers.get('x-api-key'))
  if (!auth.ok) {
    return mobilCors(NextResponse.json({ hiba: auth.error }, { status: auth.status }))
  }
  const userId = auth.userId
  const ownerId = auth.ownerId

  // Per-user rate limit (M1)
  const rl = rateLimit(`upload:user:${userId}`, 120, 60_000)
  if (!rl.ok) {
    void audit({
      userId, action: 'RATE_LIMIT_BREACH', entity: 'User', entityId: userId,
      details: { endpoint: '/api/mobile/feltoltes', scope: 'mobile-upload' },
      ip: getClientIp(req), userAgent: req.headers.get('user-agent'),
    })
    return mobilCors(NextResponse.json(
      { hiba: 'Túl sok kérés. Próbálja újra később.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    ))
  }

  // Havi videó limit kikényszerítése (workshop-szinten, a webbel egyezően)
  const sub = await getSubscription(ownerId)
  const usage = await getWorkshopUsage(ownerId)
  if (!canExceed(sub, 'videos', usage.videos)) {
    const limit = sub ? getPlanLimits(sub.plan).videosPerMonth : 0
    return mobilCors(NextResponse.json(
      { hiba: `Elérted a havi videó limitet (${limit}). Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    ))
  }
  if (!canExceed(sub, 'storage', usage.storageGB)) {
    const limit = sub ? getPlanLimits(sub.plan).storageGB : 0
    return mobilCors(NextResponse.json(
      { hiba: `Elérted a ${limit} GB tárhely limitet. Válts magasabb csomagra a folytatáshoz.` },
      { status: 403 },
    ))
  }

  try {
    const body = await req.json()
    const {
      tipus,
      auto_id,
      rendszam,
      alvazsszam,
      ugyfel_email,
      ugyfel_telefon,
      ugyfel_nev,
      keszito_neve,
      keszito_telefon,
      fajlok,
      megjegyzes,
    } = body

    const felvetelTipus = tipus === 'munkafelvetel' ? 'munkafelvetel' : 'videocheck'

    if (!fajlok || !Array.isArray(fajlok) || fajlok.length === 0) {
      return mobilCors(NextResponse.json({ hiba: 'Legalább egy fájl feltöltése kötelező!' }, { status: 400 }))
    }
    if (fajlok.length > 50) {
      return mobilCors(NextResponse.json({ hiba: 'Túl sok fájl (max 50)' }, { status: 400 }))
    }

    // Cross-tenant védelem: minden public_id-nek a saját userId-prefix-szel kell kezdődnie.
    // A méretet az R2-ből kérjük le (HeadObject), nem a kliens által megadottból — quota nem
    // játszható ki azzal, hogy a kliens 0-t küld.
    const typedFajlok = fajlok as IncomingFajl[]
    const stamp = await creatorStamp(userId)
    const validatedFajlok: Array<IncomingFajl & { size: number; uploadedById: string; uploadedByName: string }> = []
    for (const f of typedFajlok) {
      if (!isOwnKey(f.public_id, userId)) {
        return mobilCors(NextResponse.json({ hiba: 'Érvénytelen fájl-referencia (más user objektuma vagy hibás key).' }, { status: 400 }))
      }
      const actualSize = await getActualSize(f.public_id as string)
      if (actualSize === 0) {
        return mobilCors(NextResponse.json({ hiba: 'Fájl nem található az objektum-tárolón.' }, { status: 400 }))
      }
      validatedFajlok.push({ ...f, size: actualSize, uploadedById: userId, uploadedByName: stamp.createdByName })
    }

    let autoRecord: { id: string; rendszam: string; alvazsszam: string | null; ugyfelNev: string | null; ugyfelEmail: string | null; ugyfelTelefon: string | null } | null = null

    if (auto_id) {
      autoRecord = await prisma.auto.findFirst({
        where: { id: String(auto_id), userId: ownerId },
        select: { id: true, rendszam: true, alvazsszam: true, ugyfelNev: true, ugyfelEmail: true, ugyfelTelefon: true },
      })
      if (!autoRecord) {
        return mobilCors(NextResponse.json({ hiba: 'A kiválasztott autó nem található!' }, { status: 404 }))
      }
    }

    const effRendszam = (autoRecord?.rendszam ?? rendszam ?? '').toString().trim().toUpperCase()
    if (!effRendszam) {
      return mobilCors(NextResponse.json({ hiba: 'Rendszám kötelező!' }, { status: 400 }))
    }

    if (felvetelTipus === 'videocheck') {
      const effAlvazsszam = (autoRecord?.alvazsszam ?? alvazsszam ?? '').toString().trim().toUpperCase()
      const effEmail = (autoRecord?.ugyfelEmail ?? ugyfel_email ?? '').toString().trim().toLowerCase()
      const effTelefon = (autoRecord?.ugyfelTelefon ?? ugyfel_telefon ?? '').toString().trim()

      if (!effAlvazsszam) {
        return mobilCors(NextResponse.json({ hiba: 'VIN szám kötelező a videocheck rögzítéséhez!' }, { status: 400 }))
      }
      if (effAlvazsszam.length !== 17) {
        return mobilCors(NextResponse.json({ hiba: 'A VIN számnak pontosan 17 karakter hosszúnak kell lennie!' }, { status: 400 }))
      }
      if (!effEmail) {
        return mobilCors(NextResponse.json({ hiba: 'Ügyfél email kötelező a videocheck rögzítéséhez!' }, { status: 400 }))
      }
      if (!effTelefon) {
        return mobilCors(NextResponse.json({ hiba: 'Ügyfél telefonszám kötelező a videocheck rögzítéséhez!' }, { status: 400 }))
      }
    }

    const addedMeretMb = Math.round(
      validatedFajlok.reduce((s, f) => s + f.size, 0) / 1048576,
    )

    // Ha az elmúlt 8 órán belül már van 'uj' státuszú felvétel ugyanerre a rendszámra,
    // ne hozzon létre új rekordot — appendálja a fájlokat a meglévőhöz.
    const mergeWindow = new Date(Date.now() - 8 * 60 * 60 * 1000)
    const existing = await prisma.felvetel.findFirst({
      where: { userId: ownerId, rendszam: effRendszam, statusz: 'uj', createdAt: { gte: mergeWindow } },
      orderBy: { createdAt: 'desc' },
    })

    if (existing) {
      let existingFajlok: IncomingFajl[] = []
      try { existingFajlok = JSON.parse(existing.fajlok || '[]') } catch { /* */ }
      const mergedFajlok = [...existingFajlok, ...validatedFajlok]

      const updated = await prisma.felvetel.update({
        where: { id: existing.id },
        data: {
          fajlok: JSON.stringify(mergedFajlok),
          meretMb: existing.meretMb + addedMeretMb,
          alvazsszam: existing.alvazsszam ?? ((autoRecord?.alvazsszam ?? alvazsszam) ? String(autoRecord?.alvazsszam ?? alvazsszam).toUpperCase() : null),
          ugyfelNev: existing.ugyfelNev ?? (autoRecord?.ugyfelNev ?? ugyfel_nev ?? null),
          ugyfelEmail: existing.ugyfelEmail ?? (autoRecord?.ugyfelEmail ?? (ugyfel_email ? String(ugyfel_email).toLowerCase() : null)),
          ugyfelTelefon: existing.ugyfelTelefon ?? (autoRecord?.ugyfelTelefon ?? ugyfel_telefon ?? null),
          keszito: existing.keszito ?? keszito_neve ?? null,
          kesziteTelefon: existing.kesziteTelefon ?? keszito_telefon ?? null,
          megjegyzes: existing.megjegyzes ?? megjegyzes ?? null,
          autoId: existing.autoId ?? autoRecord?.id ?? null,
        },
      })

      return mobilCors(NextResponse.json({ uzenet: 'Sikeres feltöltés!', id: updated.id, tipus: felvetelTipus }))
    }

    const felvetel = await prisma.felvetel.create({
      data: {
        userId: ownerId,
        createdById: stamp.createdById,
        createdByName: stamp.createdByName,
        tipus: felvetelTipus,
        rendszam: effRendszam,
        alvazsszam: (autoRecord?.alvazsszam ?? alvazsszam) ? String(autoRecord?.alvazsszam ?? alvazsszam).toUpperCase() : null,
        ugyfelNev: autoRecord?.ugyfelNev ?? ugyfel_nev ?? null,
        ugyfelEmail: autoRecord?.ugyfelEmail
          ? autoRecord.ugyfelEmail
          : ugyfel_email ? String(ugyfel_email).toLowerCase() : null,
        ugyfelTelefon: autoRecord?.ugyfelTelefon ?? ugyfel_telefon ?? null,
        keszito: keszito_neve || null,
        kesziteTelefon: keszito_telefon || null,
        fajlok: JSON.stringify(validatedFajlok),
        meretMb: addedMeretMb,
        seruelesek: '[]',
        megjegyzes: megjegyzes || null,
        statusz: 'uj',
        autoId: autoRecord?.id ?? null,
      },
    })

    return mobilCors(NextResponse.json({ uzenet: 'Sikeres feltöltés!', id: felvetel.id, tipus: felvetelTipus }))
  } catch (err) {
    console.error(err)
    return mobilCors(NextResponse.json({ hiba: 'Szerver hiba' }, { status: 500 }))
  }
}
